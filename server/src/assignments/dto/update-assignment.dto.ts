import { PartialType } from '@nestjs/swagger';
import { CreateAssignmentDto } from './create-assignment.dto';

export class UpdateAssignmentDto extends PartialType(CreateAssignmentDto, {
  // Otherwise null passes for fields that can't be null
  skipNullProperties: false,
}) {}
