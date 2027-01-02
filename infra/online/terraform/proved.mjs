// Runs when somebody has proved their address, by the sign-up's code or by a sign-in's (signup.tf): a password nobody knows, and after
// the sign-up's no session from before. At every sign-in, so that one time it did not work does not stay.
import { randomBytes } from 'node:crypto';
import { AdminSetUserPasswordCommand, AdminUserGlobalSignOutCommand, CognitoIdentityProviderClient } from '@aws-sdk/client-cognito-identity-provider';

const pool = new CognitoIdentityProviderClient({});

export async function handler(event) {
  const signedUp = event.triggerSource === 'PostConfirmation_ConfirmSignUp';
  if (!signedUp && event.triggerSource !== 'PostAuthentication_Authentication') return event;
  const failed = (e) => console.error(event.triggerSource, event.userName, e);      // (the member's number: docs/arch/online-server.md says what to do for them)
  const late = setTimeout(failed, 4000, 'no answer');      // (after five seconds it is ended without a word)
  const who = { UserPoolId: event.userPoolId, Username: event.userName };
  try {
    await pool.send(new AdminSetUserPasswordCommand({ ...who, Password: `${randomBytes(48).toString('base64url')}aA1!`, Permanent: true }));
    if (signedUp) {
      await pool.send(new AdminUserGlobalSignOutCommand(who));
      await new Promise((done) => setTimeout(done, 1000));      // (a session made in the same second would count as ended too: the page's own is next)
    }
  } catch (e) { failed(e.name); throw e; } finally { clearTimeout(late); }
  return event;
}
