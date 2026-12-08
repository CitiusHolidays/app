/**
 * Sign-in's own options. A cold start signed out opens on the tabs, which redirect to sign-in
 * under the launch screen: that first arrival is part of the launch (the splash leaves onto the
 * photo, F14 and CH11), so it takes no stack animation. Later arrivals (after signing out) use the
 * stack's own push, or its fade under reduced motion.
 */
export function signInOptions(launching: boolean) {
  return { headerShown: false, statusBarStyle: 'light' as const, ...(launching ? { animation: 'none' as const } : null) };
}
