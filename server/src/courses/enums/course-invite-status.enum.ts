/** What happened to one email in a request to invite students to a course. */
export enum CourseInviteStatus {
  INVITED = 'INVITED',
  ALREADY_INVITED = 'ALREADY_INVITED',
  // Someone already signed up with it, so they are added from the student list instead
  HAS_ACCOUNT = 'HAS_ACCOUNT',
  INVALID = 'INVALID',
  // Nobody can sign up with this domain (see SignUpDomain), so an invite would lead nowhere
  DOMAIN_NOT_ALLOWED = 'DOMAIN_NOT_ALLOWED',
}
