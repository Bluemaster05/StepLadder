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
    expect(screen.getByText('Needs conversion')).toBeTruthy();
    expect(screen.getByRole('link').getAttribute('href')).toBe('/p');
  });

  it.each([
    ['NOT_CHECKED', 'Needs conversion'],
    ['WAITING', 'Submissions on hold'],
  ] as const)('tells TAs that submissions wait when %s, without a link they cannot open', (state, title) => {
    render(<GraderStateNotice state={state} />);
    expect(screen.getByText(title)).toBeTruthy();
    expect(screen.getByText(/submissions wait until/i)).toBeTruthy();
    expect(screen.queryByRole('link')).toBeNull();
  });
});
