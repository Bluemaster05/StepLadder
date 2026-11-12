// The grading pipeline shared by the Stepladder server and the desktop grader app.
// Nothing here may depend on Nest, MikroORM or BullMQ: callers own storage and queues.

export * from './version';

// Grader configs: their rules, defaults and file format
export * from './config/defaults';
export * from './config/exportFormat';
export * from './config/networkAccess';
export * from './config/paths';
export * from './config/resolvedConfig';
export * from './config/validateGraderConfig';

// Grading a submission
export * from './run/activityLog';
export * from './run/cleanupWorkspace';
export * from './run/dockerRunner';
export * from './run/gradeRun';
export * from './run/gradingError';
export * from './run/gradingRunPhase';
export * from './run/prepareScript';
export * from './run/prepareWorkspace';

// Grader images: platform images, setup/grader recipes and building them
export * from './images/buildLayerImage';
export * from './images/graderImageKind';
export * from './images/platformImages';
export * from './images/recipes';

// Grading feedback, cleaned before anyone sees it
export * from './feedback/sanitizeHtml';

// Logging
export * from './util/logger';
export * from './util/stackOf';
