#!/bin/bash
set -e
echo "Running JavaScript warm-up tests..."
node teachers/grade.js teachers/assignment.json
