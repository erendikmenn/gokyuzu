// Runs when too many codes came back (mail.tf): the pool's mails stop, before Amazon stops all of the account's.
import { PutConfigurationSetSendingOptionsCommand, SESv2Client } from '@aws-sdk/client-sesv2';

const ses = new SESv2Client({});

export async function handler(event) {
  await ses.send(new PutConfigurationSetSendingOptionsCommand({ ConfigurationSetName: process.env.CODES, SendingEnabled: false }));
  console.log('stopped', event.alarmData?.alarmName);
}
