// Runs when somebody has proved their address (signup.tf): a password nobody knows, and no session from before.
import { randomBytes } from 'node:crypto';
import { AdminSetUserPasswordCommand, AdminUserGlobalSignOutCommand, CognitoIdentityProviderClient } from '@aws-sdk/client-cognito-identity-provider';

const pool = new CognitoIdentityProviderClient({});

export async function handler(event) {
  if (event.triggerSource !== 'PostConfirmation_ConfirmSignUp') return event;
  const who = { UserPoolId: event.userPoolId, Username: event.userName };
  await pool.send(new AdminSetUserPasswordCommand({ ...who, Password: `${randomBytes(48).toString('base64url')}aA1!`, Permanent: true }));
  await pool.send(new AdminUserGlobalSignOutCommand(who));
  return event;
}
