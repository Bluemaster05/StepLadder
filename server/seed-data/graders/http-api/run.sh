#!/bin/bash
set -e
echo "Starting the student's server and calling its endpoints..."
node teachers/grade.js teachers/assignment.json
