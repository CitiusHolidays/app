import { Redirect } from 'expo-router';

/** A link to a page the app does not have opens its home, in place of the router's own page for developers. */
export default function NotFound() {
  return <Redirect href="/" />;
}
