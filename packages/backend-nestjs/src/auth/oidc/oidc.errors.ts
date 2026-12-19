export class OidcBadRequestError extends Error {}

export class OidcUnauthorizedError extends Error {}

export class OidcNotFoundError extends Error {}

export class OidcLinkRequiredError extends Error {
  constructor(
    readonly linkToken: string,
    readonly email: string,
  ) {
    super('An existing local account must confirm this identity link');
  }
}
