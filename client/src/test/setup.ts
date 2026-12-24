import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';
import { dismissNotification, getNotifications } from '@/lib/notifications';

afterEach(() => {
  cleanup();
  getNotifications().forEach((item) => dismissNotification(item.key));
});
