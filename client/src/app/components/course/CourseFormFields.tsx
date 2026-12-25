import {
  MAX_COURSE_SEQUENCE_NUMBER,
  MAX_COURSE_TITLE_LENGTH,
  type CourseFormFieldsState,
} from './types';
import styles from './CreateCourseModal.module.css';

export interface CourseFormFieldsProps {
  /** Prefix for the input ids; the title input is `${idPrefix}-title` */
  idPrefix: string;
  fields: CourseFormFieldsState;
  disabled?: boolean;
}

/** The title, sequence number, semester and year inputs shared by the create and edit course windows. */
export function CourseFormFields({ idPrefix, fields, disabled = false }: CourseFormFieldsProps) {
  const { title, setTitle, sequenceNumber, setSequenceNumber, semester, setSemester, year, setYear } = fields;
  const trimmedLength = title.trim().length;
  const displayLength = title.length;
  const isOverLimit = trimmedLength > MAX_COURSE_TITLE_LENGTH;
  const isNearLimit = !isOverLimit && displayLength >= MAX_COURSE_TITLE_LENGTH - 5;

  return (
    <>
      {/* Header row: Course Title with underline and live character count */}
      <div className={styles.titleBlock}>
        <div className={styles.titleRow}>
          <div className={styles.titleInputWrapper}>
            <input
              id={`${idPrefix}-title`}
              type="text"
              className={styles.titleInput}
              placeholder="Course Title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              aria-describedby={`${idPrefix}-title-count`}
              aria-invalid={isOverLimit || undefined}
              autoFocus={!disabled}
              disabled={disabled}
              required
            />
          </div>
          <div className={`${styles.titleLine} ${isOverLimit ? styles.titleLineError : ''}`} />
        </div>
        <div
          id={`${idPrefix}-title-count`}
          className={`${styles.charCount} ${
            isOverLimit ? styles.charCountOver : isNearLimit ? styles.charCountNear : ''
          }`}
          aria-live="polite"
        >
          {isOverLimit
            ? `${trimmedLength} / ${MAX_COURSE_TITLE_LENGTH} characters — must be ${MAX_COURSE_TITLE_LENGTH} or fewer`
            : `${displayLength} / ${MAX_COURSE_TITLE_LENGTH} characters`}
        </div>
      </div>

      {/* Fields Container */}
      <div className={styles.fieldsContainer}>
        {/* Sequence Number */}
        <div className={styles.formGroup}>
          <label className={styles.fieldLabel} htmlFor={`${idPrefix}-sequence-number`}>
            <span>Sequence Number</span>
            <span className={styles.optionalTag}>Optional</span>
          </label>
          <input
            id={`${idPrefix}-sequence-number`}
            type="number"
            min="0"
            max={MAX_COURSE_SEQUENCE_NUMBER}
            className={styles.input}
            placeholder="e.g. 465"
            value={sequenceNumber}
            onChange={(e) => setSequenceNumber(e.target.value)}
            disabled={disabled}
          />
        </div>

        {/* Two column row: Semester and Year */}
        <div className={styles.fieldsRow}>
          {/* Semester */}
          <div className={styles.formGroup}>
            <label className={styles.fieldLabel} htmlFor={`${idPrefix}-semester`}>
              <span>Semester</span>
              <span className={styles.optionalTag}>Optional</span>
            </label>
            <div className={styles.selectWrapper}>
              <select
                id={`${idPrefix}-semester`}
                className={styles.selectInput}
                value={semester}
                onChange={(e) => setSemester(e.target.value)}
                disabled={disabled}
              >
                <option value="">None</option>
                <option value="Fall">Fall</option>
                <option value="Winter">Winter</option>
                <option value="Summer">Summer</option>
              </select>
              <div className={styles.selectArrow} aria-hidden="true">
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <polyline points="6 9 12 15 18 9" />
                </svg>
              </div>
            </div>
          </div>

          {/* Year */}
          <div className={styles.formGroup}>
            <label className={styles.fieldLabel} htmlFor={`${idPrefix}-year`}>
              <span>Year</span>
              <span className={styles.optionalTag}>Optional</span>
            </label>
            <input
              id={`${idPrefix}-year`}
              type="number"
              min="1900"
              max="2100"
              className={styles.input}
              placeholder="e.g. 2026"
              value={year}
              onChange={(e) => setYear(e.target.value)}
              disabled={disabled}
            />
          </div>
        </div>
      </div>
    </>
  );
}
