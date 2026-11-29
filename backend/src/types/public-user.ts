export interface PublicUser {
  id: string;
  email: string;
  displayName: string;
}

export interface UserCredentials extends PublicUser {
  passwordHash: string;
}
