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

  it('tells TAs only about submissions on hold, without a link they cannot open', () => {
    const { container, rerender } = render(<GraderStateNotice state="NOT_CHECKED" />);
    expect(container.innerHTML).toBe('');
    rerender(<GraderStateNotice state="WAITING" />);
    expect(screen.getByText('Submissions on hold')).toBeTruthy();
    expect(screen.queryByRole('link')).toBeNull();
  });
});
