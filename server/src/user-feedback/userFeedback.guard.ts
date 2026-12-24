import { CanActivate, Injectable, NotFoundException } from '@nestjs/common';
import { userFeedbackEnabled } from './userFeedbackEnabled';

/** Makes a route answer 404 unless the server collects feedback. */
@Injectable()
export class UserFeedbackGuard implements CanActivate {
  canActivate(): boolean {
    if (!userFeedbackEnabled()) {
      throw new NotFoundException('Feedback is not turned on for this server');
    }
    return true;
  }
}
