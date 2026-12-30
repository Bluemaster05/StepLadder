
## Project Walkthrough Notes & Changes to Make

- ✅ **deploy to virtual machine!** 

- ✅ be able to create a course 

- ✅ point value system inside step creation modal - make clearer
- ✅ file type submission for steps, for example .png's, zips; seperate code & file upload for type of submissions
- ✅ sending an email once all steps have been graded => southern has a mail exchange sender application we can use (PR #111: sends an "Assignment fully graded" email and supports Microsoft 365 via Microsoft Graph — docs/Email.md)
- ✅ change the layout (rename "confirm grade" to "change grade" or remove button entirely)
- ✅ no more than 3 clicks to get anymore => be able to access progress overview quicker 
- ✅ teachers should be able to attatch files, links, photos, to steps AND assignments
- ✅ be able to save steps as drafts, so we don't have to attatch an autograder/test runner immedietly
- ✅ multiple roles, and have conditional checking to scope permissions, roles in array instead of as a string, possibly
- 🔄 grader configs - flag or something to show that tests have started running, currently the time limit might end up being too short (may end the session before testing begins) (setup/build commands now run ahead of time in cached images, and workspace prepare + Docker startup/image-load timeouts are separate from the run timeout; no in-script "tests started" signal)
- ✅ show logs from the test runner to the teacher - they can see in grading runs
- ✅ file navigation for adding test files & navigating to student code (PR #112: browse files inside submitted zips and edit a step's test suite in place with syntax highlighting)
- ✅ check source code for what happens when you recieve a higher point total than the minimum - you proceed to the next step (added explanation of how step progression works w attempt limit in step creation)

