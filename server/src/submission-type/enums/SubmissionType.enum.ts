export enum SubmissionTypeEnum {
  RichText = 'RichText',
  PlainText = 'PlainText',
  /** A zip of code, unpacked into the grader's student folder. */
  FileUpload = 'FileUpload',
  /** One file of any allowed type (image, PDF, document, zip...), kept as uploaded. */
  File = 'File',
  None = 'None',
}
