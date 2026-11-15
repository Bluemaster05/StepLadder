/**
 * Runs inside the grading container (python3 -c PREPARE_SCRIPT '<json args>') before the
 * grader, to unpack the zips into the container's size-capped /workspace. The host never
 * unzips anything, so a zip bomb can only fill the container's own space.
 *
 * Exit codes: 0 ok, 1 bad input (corrupt zip, bad path), 2 too large once unzipped.
 * The reason is the last line on stderr.
 */
export const PREPARE_SCRIPT = String.raw`
import errno, json, os, shutil, sys, zipfile, zlib

args = json.loads(sys.argv[1])
workspace = args["workspace"]
remaining = [args["maxUnzippedBytes"]]
max_mb = args["maxUnzippedBytes"] // (1024 * 1024)


def fail(message, code=1):
    print(message, file=sys.stderr)
    sys.exit(code)


def too_large(label):
    fail("The %s is too large once unzipped (more than %d MB)" % (label, max_mb), 2)


def inside(relative):
    target = os.path.normpath(os.path.join(workspace, relative))
    if target != workspace and not target.startswith(workspace + os.sep):
        fail('Config path "%s" is outside the workspace' % relative)
    return target


def extract(zip_path, dest, label):
    try:
        archive = zipfile.ZipFile(zip_path)
    except (zipfile.BadZipFile, OSError):
        fail("The %s is not a valid zip file" % label)
    with archive:
        entries = archive.infolist()
        if len(entries) > args["maxEntries"]:
            fail("The %s has too many files (more than %d)" % (label, args["maxEntries"]), 2)
        # Entries can't unpack to more than their declared size, so this bounds the output
        declared = sum(entry.file_size for entry in entries)
        if declared > remaining[0]:
            too_large(label)
        remaining[0] -= declared
        try:
            # extractall drops absolute paths and ".." parts, so nothing lands outside dest
            archive.extractall(dest)
        except OSError as err:
            if err.errno in (errno.ENOSPC, errno.EDQUOT):
                too_large(label)
            raise
        except (zipfile.BadZipFile, zlib.error, EOFError, NotImplementedError):
            fail("The %s is not a valid zip file" % label)


def unwrap_single_folder(directory):
    # A zip whose only entry is one folder is unpacked from inside that folder
    while True:
        items = os.listdir(directory)
        if len(items) != 1:
            return
        nested = os.path.join(directory, items[0])
        if os.path.islink(nested) or not os.path.isdir(nested):
            return
        # Moved aside first, so a child with the folder's own name has somewhere to go
        staging = os.path.join(directory, ".unwrap-" + os.urandom(8).hex())
        os.rename(nested, staging)
        for item in os.listdir(staging):
            os.rename(os.path.join(staging, item), os.path.join(directory, item))
        os.rmdir(staging)


def copy_in(source, relative):
    target = inside(relative)
    os.makedirs(os.path.dirname(target), exist_ok=True)
    shutil.copyfile(source, target)


def main():
    student = inside(args["studentDir"])
    grader = inside(args["graderDir"])
    os.makedirs(student, exist_ok=True)
    os.makedirs(grader, exist_ok=True)

    extract(args["graderZip"], grader, "grading file")
    if args["unwrapSingleFolder"]:
        unwrap_single_folder(grader)

    if args["studentZip"]:
        extract(args["studentZip"], student, "submission")
        if args["unwrapSingleFolder"]:
            unwrap_single_folder(student)

    if args.get("studentFile"):
        copy_in(args["studentFile"]["from"], args["studentFile"]["to"])

    if args["textAnswer"]:
        copy_in(args["textAnswer"]["from"], args["textAnswer"]["to"])
    copy_in(args["inputFrom"], args["inputFilePath"])

    # Only the grader may produce results, not files that came in the zips
    for relative in args["resultFiles"]:
        target = inside(relative)
        if os.path.isdir(target) and not os.path.islink(target):
            shutil.rmtree(target)
        elif os.path.lexists(target):
            os.remove(target)
        os.makedirs(os.path.dirname(target), exist_ok=True)

    # The grader runs as an unprivileged user, so it gets the whole workspace
    if args["owner"]:
        uid, gid = args["owner"]["uid"], args["owner"]["gid"]
        os.lchown(workspace, uid, gid)
        for directory, subdirs, files in os.walk(workspace):
            for name in subdirs + files:
                os.lchown(os.path.join(directory, name), uid, gid)


try:
    main()
except OSError as err:
    if err.errno in (errno.ENOSPC, errno.EDQUOT):
        too_large("upload")
    fail("Could not lay out the workspace: %s" % err)
`;
