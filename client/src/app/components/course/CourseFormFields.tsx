import type { CourseFormFieldsState } from './types';
import styles from './CreateCourseModal.module.css';

export interface CourseFormFieldsProps {
  /** Prefix for the input ids; the title input is `${idPrefix}-title` */
  idPrefix: string;
  fields: CourseFormFieldsState;
}

/** The title, sequence number, semester and year inputs shared by the create and edit course windows. */
export function CourseFormFields({ idPrefix, fields }: CourseFormFieldsProps) {
  const { title, setTitle, sequenceNumber, setSequenceNumber, semester, setSemester, year, setYear } = fields;

  return (
    <>
      {/* Header row: Course Title with underline */}
      <div className={styles.titleRow}>
        <div className={styles.titleInputWrapper}>
          <input
            id={`${idPrefix}-title`}
            type="text"
            className={styles.titleInput}
            placeholder="Course Title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={50}
            autoFocus
            required
          />
        </div>
        <div className={styles.titleLine} />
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
            className={styles.input}
            placeholder="e.g. 465"
            value={sequenceNumber}
            onChange={(e) => setSequenceNumber(e.target.value)}
          />
          <span className={styles.fieldHelp}>Course catalog or sequence number</span>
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
              >
                <option value="">None / Not specified</option>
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
            <span className={styles.fieldHelp}>Term in which the course is offered</span>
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
            />
            <span className={styles.fieldHelp}>Academic offering year</span>
          </div>
        </div>
      </div>
    </>
  );
}
