// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { GraderStateNotice } from './GraderStateNotice';

afterEach(cleanup);

describe('the grader notice on a step', () => {
  it.each([null, undefined, 'READY'] as const)('shows nothing for %s', (state) => {
    const { container } = render(<GraderStateNotice state={state} playgroundHref="/p" />);
    expect(container.innerHTML).toBe('');
  });

  it('sends the teacher to the playground to convert a step', () => {
    render(<GraderStateNotice state="NOT_CHECKED" playgroundHref="/p" />);
    expect(screen.getByText('Needs grader check')).toBeTruthy();
    expect(screen.getByRole('link').getAttribute('href')).toBe('/p');
  });

  it('warns that one container lets students change their scores, not that they wait', () => {
    render(<GraderStateNotice state="SINGLE_CONTAINER" />);
    expect(screen.getByText('Not tamper-resistant')).toBeTruthy();
    expect(screen.getByText(/can read tests or change its own score/)).toBeTruthy();
    expect(screen.queryByText(/stay on hold/i)).toBeNull();
  });

  it.each([
    ['NOT_CHECKED', 'Needs grader check'],
    ['WAITING', 'Submissions on hold'],
  ] as const)('tells TAs that submissions wait when %s, without a link they cannot open', (state, title) => {
    render(<GraderStateNotice state={state} />);
    expect(screen.getByText(title)).toBeTruthy();
    expect(screen.getByText(/submissions stay on hold until/i)).toBeTruthy();
    expect(screen.queryByRole('link')).toBeNull();
  });
});
