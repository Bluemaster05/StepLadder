/**
 * Images a grader config may use, with what teachers see when picking one. Every image is
 * run as a platform image (see DOCKERFILES in submissions/graderImages.ts) that adds what
 * grading needs: python3 (unpacks the zips), coreutils (sleep, timeout, head, stat, gzip),
 * strace (activity log) and a `node` user with uid/gid 1000 (the grader runs as it).
 *
 * The first entry is the default for new configs and the built-in config.
 */
export const GRADER_IMAGE_CATALOG = [
  {
    image: 'node:20-bullseye',
    name: 'Node.js 20 (legacy)',
    environment: 'Node.js 20 on Debian 11',
    description:
      'The original grader image, kept so existing graders work unchanged. Node 20 and Debian 11 no longer get security updates; pick Node.js 24 for new JavaScript graders.',
    included: ['Node.js 20', 'npm', 'Python 3.9', 'git', 'curl', 'make', 'gcc'],
  },
  {
    image: 'node:24-trixie',
    name: 'Node.js 24',
    environment: 'Node.js 24 LTS on Debian 13',
    description:
      'JavaScript and TypeScript graders. Install packages like jest or tsx with a setup command.',
    included: [
      'Node.js 24',
      'npm',
      'Yarn 1',
      'Python 3.13',
      'git',
      'curl',
      'make',
      'gcc',
    ],
  },
  {
    image: 'python:3.12-slim-trixie',
    name: 'Python 3.12',
    environment: 'Python 3.12 on Debian 13 (slim)',
    description:
      'Python graders. Install pytest or other packages with a setup command.',
    included: ['Python 3.12', 'pip'],
  },
  {
    image: 'eclipse-temurin:21-jdk-noble',
    name: 'Java 21',
    environment: 'Eclipse Temurin JDK 21 on Ubuntu 24.04',
    description:
      'Java graders. Maven, Gradle and JUnit are not included; add them with a setup command.',
    included: ['JDK 21 (javac, java, jar)', 'Python 3.12', 'curl'],
  },
  {
    image: 'mcr.microsoft.com/dotnet/sdk:10.0-noble',
    name: '.NET 10',
    environment: '.NET 10 LTS SDK on Ubuntu 24.04',
    description:
      'C# and F# graders. Restore NuGet packages in a setup or build command, since grading runs offline.',
    included: ['.NET 10 SDK', 'PowerShell', 'Python 3.12', 'git', 'curl'],
  },
  {
    image: 'gcc:14-trixie',
    name: 'C / C++ (GCC 14)',
    environment: 'GCC 14 on Debian 13',
    description: 'C and C++ graders built with gcc, g++ and make.',
    included: ['gcc / g++ 14', 'make', 'Python 3.13', 'git', 'curl'],
  },
  {
    image: 'ubuntu:24.04',
    name: 'Ubuntu (minimal)',
    environment: 'Ubuntu 24.04 LTS',
    description:
      'A nearly empty image to build your own environment on. Install what you need with apt-get in a setup command.',
    included: [
      'Python 3.12',
      'bash',
      'coreutils',
      'apt-get',
      'CA certificates',
    ],
  },
] as const;

export type ApprovedGraderImage =
  (typeof GRADER_IMAGE_CATALOG)[number]['image'];

export const APPROVED_GRADER_IMAGES: readonly ApprovedGraderImage[] =
  GRADER_IMAGE_CATALOG.map((entry) => entry.image);

export const DEFAULT_GRADER_IMAGE: ApprovedGraderImage =
  GRADER_IMAGE_CATALOG[0].image;
