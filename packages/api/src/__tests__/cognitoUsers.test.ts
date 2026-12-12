// The club API's user pool client (DELETE /me): AdminDeleteUser on its own pool, by the account's
// Cognito sub; a user already gone is done, any other failure is not.
import {
  AdminDeleteUserCommand,
  InternalErrorException,
  UserNotFoundException,
} from '@aws-sdk/client-cognito-identity-provider';
import { cognitoUsers } from '../clients';

const POOL = 'us-east-1_TestPool1';
const SUB = '0f1e2d3c-4b5a-4987-8a6b-5c4d3e2f1a0b';
const meta = { $metadata: {}, message: 'from the test' };

it('deletes the user by sub in its own pool, with AdminDeleteUser', async () => {
  const send = jest.fn(async (_command: unknown) => ({}));
  await cognitoUsers(POOL, { send } as never).deleteUser(SUB);
  expect(send).toHaveBeenCalledTimes(1);
  const command = send.mock.calls[0]![0];
  expect(command).toBeInstanceOf(AdminDeleteUserCommand);
  expect((command as AdminDeleteUserCommand).input).toEqual({ UserPoolId: POOL, Username: SUB });
});

it('treats a user already deleted as done (the request sent again)', async () => {
  const send = jest.fn(async () => {
    throw new UserNotFoundException(meta);
  });
  await expect(cognitoUsers(POOL, { send } as never).deleteUser(SUB)).resolves.toBeUndefined();
});

it('lets any other failure through, so the request can be sent again', async () => {
  const send = jest.fn(async () => {
    throw new InternalErrorException(meta);
  });
  await expect(cognitoUsers(POOL, { send } as never).deleteUser(SUB)).rejects.toBeInstanceOf(
    InternalErrorException,
  );
});
