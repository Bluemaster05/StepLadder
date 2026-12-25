import { PartialType } from '@nestjs/swagger';
import { CreateStepDto } from './create-step.dto';

export class UpdateStepDto extends PartialType(CreateStepDto, {
  // Otherwise null passes for fields that can't be null
  skipNullProperties: false,
}) {}
