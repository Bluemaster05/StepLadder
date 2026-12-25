import type { ReactNode } from 'react';
import { render } from '@testing-library/react';
import SnackbarHost from '@/app/SnackbarHost';

/** Renders `ui` with the snackbars the root layout shows beside every page. */
export function renderWithSnackbars(ui: ReactNode) {
  return render(
    <>
      {ui}
      <SnackbarHost />
    </>
  );
}
