# Project API

All endpoints in the project are fully documented in the OpenApi/swagger docs with comprehensive schemas and examples.

## Endpoints 

### App


- GET
/api


### Users


- POST
/api/users/teacher
Create a new teacher



- GET
/api/users
Get all users



- GET
/api/users/course/{courseId}
Get all users in a specific course



- GET
/api/users/{id}
Get a user by ID



- DELETE
/api/users/{id}
Delete a user


### Courses


- POST
/api/courses
Create a new course



- GET
/api/courses
Get all courses



- GET
/api/courses/{id}/member
Get all members of a course



- POST
/api/courses/{id}/member
Add a member to a course



- PATCH
/api/courses/member/{memberId}
Update a member in a course



- GET
/api/courses/member/{membershipId}
Get a member of a course by membership ID



- GET
/api/courses/{id}
Get a course by ID



- PATCH
/api/courses/{id}
Update a course by ID



- DELETE
/api/courses/{id}
Delete a course by ID


### Assignments


- POST
/api/assignments
Create a new assignment



- GET
/api/assignments
Get all assignments, optionally filtered by course ID



- GET
/api/assignments/{id}
Get a specific assignment by ID



- PATCH
/api/assignments/{id}
Update an existing assignment



- DELETE
/api/assignments/{id}
Delete an existing assignment



- GET
/api/assignments/{id}/students
Get progress breakdown for all students in the course for this assignment



- GET
/api/assignments/{id}/students/{studentId}/steps
Get all steps and progress information for a specific student on this assignment



- GET
/api/assignments/{id}/students/{studentId}


### Steps


- POST
/api/steps
Create a new step



- GET
/api/steps
Find all steps



- GET
/api/steps/{id}
Get a specific step by ID



- PATCH
/api/steps/{id}
Update an existing step



- DELETE
/api/steps/{id}
Delete a step



- GET
/api/steps/progress/{assignmentId}
Get step progression info for a student in an assignment


### GradingType


- GET
/api/grading-type
Get all grading types



- GET
/api/grading-type/{id}
Get a specific grading type by ID


### SubmissionType


- GET
/api/submission-type
Get all submission types



- GET
/api/submission-type/{id}
Get a specific submission type by ID


### Submissions


- POST
/api/submissions
Create a new submission



- GET
/api/submissions
Find all submissions for the current user



- GET
/api/submissions/{id}
Find a specific submission by ID



- PATCH
/api/submissions/{id}
Used to grade a submission



- DELETE
/api/submissions/{id}
Delete a specific submission by ID



- POST
/api/submissions/checkoff/{submissionId}
Approve or un-approve a submission for MANUAL_CHECKOFF steps


### Auth


- POST
/api/auth/register
Register a new user



- POST
/api/auth/login
Login a user



- POST
/api/auth/refresh
Refresh access token using refresh token cookie




- POST
/api/auth/logout
Logout the current user




- GET
/api/auth/profile
Get the profile of the current user




- GET
/api/auth/csrf-token
Get a CSRF token