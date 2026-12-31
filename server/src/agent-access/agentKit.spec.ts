import { unzipSync, strFromU8 } from 'fflate';
import type { LabDto } from '../labs/dto/lab.dto';
import { agentKitFiles, TOKEN_ENV, zipKit } from './agentKit';

const lab = {
  id: 4,
  name: 'Stacks',
  totalPoints: 10,
  buildCommand: null,
  settings: {
    graderDir: 'graders',
    inputFilePath: 'graders/input.json',
    outputFilePath: 'out/result.json',
  },
} as unknown as LabDto;

describe('agentKitFiles', () => {
  const files = agentKitFiles(
    lab,
    'https://api.example/api/mcp',
    'https://app.example/teacher/playground/4',
  );

  it('has instructions for each agent and MCP settings that read the token from the environment', () => {
    expect(Object.keys(files)).toEqual(
      expect.arrayContaining([
        'AGENTS.md',
        'CLAUDE.md',
        '.github/copilot-instructions.md',
        '.mcp.json',
        '.vscode/mcp.json',
        '.cursor/mcp.json',
        'grader/run.sh',
        'grader/grade.py',
      ]),
    );
    expect(files['.mcp.json']).toContain(`\${${TOKEN_ENV}}`);
    expect(files['.mcp.json']).toContain('https://api.example/api/mcp');
    expect(files['CLAUDE.md']).toBe('@AGENTS.md\n');
    expect(files['.github/copilot-instructions.md']).toBe(files['AGENTS.md']);
  });

  it("follows the lab's own paths", () => {
    expect(files['AGENTS.md']).toContain('lab **4**');
    expect(files['AGENTS.md']).toContain('out/result.json');
    expect(files['grader/run.sh']).toContain('/workspace/graders/input.json');
  });

  it('keeps student code out of the grader', () => {
    expect(files['AGENTS.md']).toContain('"submission"');
    expect(files['AGENTS.md']).toContain('check_grader');
    expect(files['grader/grade.py']).toContain(
      'from stepladder import submission',
    );
    expect(files['grader/grade.py']).not.toContain('importlib');
  });

  it('never holds a token', () => {
    for (const content of Object.values(files)) {
      expect(content).not.toMatch(/slp_[A-Za-z0-9_-]{20,}/);
    }
  });

  it('zips every file', () => {
    const unzipped = unzipSync(zipKit(files));
    expect(Object.keys(unzipped).sort()).toEqual(Object.keys(files).sort());
    expect(strFromU8(unzipped['AGENTS.md'])).toBe(files['AGENTS.md']);
  });
});
