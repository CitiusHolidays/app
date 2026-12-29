package com.citiusholidays.network

import android.os.Build
import android.os.ParcelFileDescriptor
import android.system.Os
import android.system.OsConstants
import android.util.Log
import com.facebook.react.modules.network.OkHttpClientProvider
import java.io.FileDescriptor
import java.io.FileInputStream
import java.net.InetAddress
import java.net.Socket
import java.net.SocketAddress
import javax.net.SocketFactory
import okhttp3.Interceptor
import okhttp3.RequestBody
import okhttp3.Response

/**
 * Makes the phone close a connection whose sent bytes nobody has confirmed for [UNCONFIRMED_MS], in
 * every client React Native's `OkHttpClientProvider` hands out: `fetch`, `XMLHttpRequest`, uploads
 * and web sockets. Without it a connection that died in an outage stays in OkHttp's pool, and every
 * request to that server goes out on it.
 *
 * The limit is Linux's TCP_USER_TIMEOUT. It runs only while sent bytes wait to be confirmed by the
 * other end's network stack, so a server that is slow to answer, an upload that crawls and a web
 * socket with nothing to say all stay connected.
 */
object DeadConnections {
  private const val TAG = "DeadConnections"
  private const val UNCONFIRMED_MS = 20_000
  /** From linux/tcp.h; `OsConstants` has no public name for it. */
  private const val TCP_USER_TIMEOUT = 18

  /** Call once, after everything else that sets a client factory and before the first request. */
  @JvmStatic
  fun install() {
    // Built by the factory already in place (expo-app-metrics sets one), whose observers are kept.
    val current = OkHttpClientProvider.createClient()
    OkHttpClientProvider.setOkHttpClientFactory {
      OkHttpClientProvider.createClientBuilder()
        .apply {
          current.interceptors.forEach { addInterceptor(it) }
          current.networkInterceptors.forEach { addNetworkInterceptor(it) }
        }
        .eventListenerFactory(current.eventListenerFactory)
        .addInterceptor(SendBodyOnce)
        .socketFactory(LimitedSocketFactory)
        .build()
    }
    Log.i(TAG, "Connections close after $UNCONFIRMED_MS ms without confirmation")
  }

  private fun limit(socket: Socket) {
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        ParcelFileDescriptor.fromSocket(socket).use { setLimit(it.fileDescriptor) }
      } else {
        // `fromSocket` does not copy the descriptor before Android 10: closing it closes the socket.
        setLimit((socket.getInputStream() as FileInputStream).fd)
      }
    } catch (error: Exception) {
      // The connection itself is fine; it only lacks the limit.
      Log.w(TAG, "No limit on this connection", error)
    }
  }

  private fun setLimit(descriptor: FileDescriptor) =
    Os.setsockoptInt(descriptor, OsConstants.IPPROTO_TCP, TCP_USER_TIMEOUT, UNCONFIRMED_MS)

  private class LimitedSocket : Socket() {
    override fun connect(endpoint: SocketAddress?, timeout: Int) {
      super.connect(endpoint, timeout)
      limit(this)
    }
  }

  /** OkHttp calls only the first; the others are `SocketFactory`'s contract. */
  private object LimitedSocketFactory : SocketFactory() {
    override fun createSocket(): Socket = LimitedSocket()

    override fun createSocket(host: String?, port: Int): Socket = throw UnsupportedOperationException()

    override fun createSocket(host: String?, port: Int, localHost: InetAddress?, localPort: Int): Socket =
      throw UnsupportedOperationException()

    override fun createSocket(host: InetAddress?, port: Int): Socket = throw UnsupportedOperationException()

    override fun createSocket(address: InetAddress?, port: Int, localAddress: InetAddress?, localPort: Int): Socket =
      throw UnsupportedOperationException()
  }

  /**
   * When a connection fails after a request went out on it, OkHttp sends the request again to the
   * server's next address, a POST too, although the server may have acted on the first. A body
   * marked one-shot is sent again only when none of it can have left the phone.
   */
  private object SendBodyOnce : Interceptor {
    override fun intercept(chain: Interceptor.Chain): Response {
      val request = chain.request()
      val body = request.body ?: return chain.proceed(request)
      return chain.proceed(request.newBuilder().method(request.method, OneShotBody(body)).build())
    }
  }

  private class OneShotBody(private val body: RequestBody) : RequestBody() {
    override fun contentType() = body.contentType()

    override fun contentLength() = body.contentLength()

    override fun isDuplex() = body.isDuplex()

    override fun isOneShot() = true

    override fun writeTo(sink: okio.BufferedSink) = body.writeTo(sink)
  }
}
