# User Stories

## Students

1. As a student, I want to be able to view all the courses I am enrolled in so that I can easily access them. ✅
2. As a student, I want to be able to view the assignments for each course so that I can see what I need to do. ✅
3. As a student, I want to be able to submit my work for each assignment so that I can get it graded. ✅
4. As a student, I want to be able to view the grades for each assignment so that I can see how I am doing. ✅

## Teachers

1. As a teacher, I want to be able to create and manage courses so that I can provide course materials and assignments to students. ✅
2. As a teacher, I want to be able to view all the courses I am teaching so that I can easily access them. ✅
3. As a teacher, I want to be able to view the assignments for each course so that I can see what students need to do. ✅
4. As a teacher, I want to be able to view the submissions for each assignment so that I can see what students have submitted. ✅
5. As a teacher, I want to be able to grade the submissions for each assignment so that I can provide feedback to students. ✅
6. As a teacher, I want to be able to view the grades for each assignment so that I can see how students are doing. ✅
7. As a teacher, I want to be able to view the statistics and progress of my students in each assignment. ✅
8. As a teacher, I want to be able to provide step content as HTML so I can fully control the appearance of my steps. ✅
9. As a teacher, I want to be able to provide step content as Rich Text so that I can easily create content for my steps. ✅
10. As a teacher, I want to be able to autograde code submissions so that I don't have to manually grade them and my students get instant feedback. ✅
11. As a teacher, I want to be able to run the autograding environment localally so I can test my grading files before publishing them to the website. ✅ (Built as the web Grading Playground instead of a local app, after Dakota's advice. Labs, sample runs, a shell in the container, and Save to step.)
12. As a teacher, I want to be able to control the autograding enviornment's internet access so I can control wether students can access the internet or not in their code. ✅
13. As a teacher, I want to see audit information for autograde runs so I can see if students had malicous code run in their code. ✅
14. As a teacher, I want to be able to make steps check-off so that TAs and I can manually check students progress. ✅
15. As a teacher, I want the option to show all steps or have steps unlock sequentially so that I can either let students see the whole assignment or have to advance one step at a time. ✅
16. As a teacher, I want to be able to edit steps so that I can make corrections or fixes. ✅
17. As a teacher, I want to be able to make overides per student in case I make an update that means a student deserves more attempts on a step now. ✅
18. As a teacher, I want to see stats per course so that I can see how my students are doing in the course. ✅
19. As a teacher, I want to be able to see stats per assignment including things like bell curves to see how the class did on an assignment. ✅ (Course, assignment and step analytics with score histograms, box plots, timelines and CSV export — PR #116, docs/Analytics.md)
20. As a teacher, I want to have the system flag submissions that are similar to others so I can see if students are cheating and sharing solutions. ✅
21. As a teacher, I want to be able to be able to see who needs check-offs so that I can do them remotely when TAs aren't available. ✅
22. As a teacher, I want to be able to export student data so that I can use it for external purposes. ✅ (**Export grades** on a course's roster downloads a CSV)
23. As a teacher, I want to be able to archive a course when it's over so that it's out of the way but nothing is lost. ✅
24. As a teacher, I want my AI coding agent to be able to test graders on the server so that I can build graders faster. ✅
25. As a teacher, I want to allow Docker inside a grading run so that I can grade assignments that use containers. ✅

## Teaching Assistants (TA)

1. As a TA, I want to be able to view all the courses I am assigned to so that I can easily access them. ✅
2. As a TA, I want to be able to view the assignments for each course so that I can see what students need to do. ✅
3. As a TA, I want to be able to view the submissions for each assignment so that I can see what students have submitted. ✅
4. As a TA, I want to be able to check-off student steps so that I can help students proceed in their assignments. ✅
5. As a TA, I want to be able to view the grades for each assignment so that I can see how students are doing. ✅
6. As a TA, I want to be able to flag submissions that are similar to others so I can see if students are cheating and sharing solutions. ✅
7. As a TA, I want to see stats in a course to let me know what students are ready to be checked off so I can prioritize them. ✅
8. As a TA, I want to be able to see all steps in an assignment where the steps are sequentiall unlocked so I can see what the students will be doing before they do it. ✅
9. As a TA, I want to see a section on the assignment to be able to inform me of how to grade a submission before check-off so that the instructor can tell me information I need to look for. ✅

## Platform Admins

1. As a platform admin, I want to be able to invite teachers to the platform so that I can add new teachers to the system. ✅ (Create user on the Users page can email a link for the new account to choose its own password — docs/Email.md)
2. As a platform admin, I want to be able to view all the platform statistics so that I can see how the platform is being used. ✅
3. As a platform admin, I want to be able to change platform level settings so that I can manage the platform. ✅ (grading limits, logging, email, sign-up domains, playground shells, and coding agent access)
4. As a platform admin, I want to see how much storage the platform uses and clear old grader images so that the server doesn't run out of disk. ✅
5. As a platform admin, I want to let a student or teacher see the platform monitoring pages without changing anything so that someone else can help watch the app. ✅ (platform viewer role, set on the Users page)
