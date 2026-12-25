/** How email leaves the app. */
export enum MailProvider {
  SMTP = 'SMTP',
  /** The school's Microsoft 365, through the Microsoft Graph API, for when SMTP is blocked */
  MICROSOFT_GRAPH = 'MICROSOFT_GRAPH',
}
