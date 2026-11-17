import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseBoolPipe,
  ParseIntPipe,
  Post,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiParam,
  ApiProduces,
  ApiQuery,
  ApiResponse,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { createReadStream } from 'fs';
import { Roles } from '../../auth/roles.decorator';
import { Role } from '../../users/enums/role.enum';
import { CurrentUser } from '../../common/decorators/currentUser.decorator';
import { type JwtPayload } from '../../common/types/JwtPayload.interface';
import { ErrorResponseDto } from '../../common/dto/error-response.dto';
import { ZipUploadInterceptor } from '../../common/uploads/zip-upload.interceptor';
import { AssignmentAttachmentsService } from './assignment-attachments.service';
import { AssignmentAttachmentResponseDto } from './assignment-attachment-response.dto';
import { AttachmentFilePipe, isInlineType } from './attachment-file.pipe';
import { CreateAttachmentLinkDto } from './create-attachment-link.dto';

const STEP_ID_QUERY = {
  name: 'stepId',
  required: false,
  type: Number,
  description:
    'Attach to this step of the assignment instead of the whole assignment',
} as const;

@Controller('assignments/:id/attachments')
export class AssignmentAttachmentsController {
  constructor(private readonly attachments: AssignmentAttachmentsService) {}

  @Get()
  @ApiOperation({
    summary:
      "List an assignment's attachments and its steps' (by stepId). Students don't get those of draft steps.",
  })
  @ApiParam({ name: 'id', type: Number })
  @ApiResponse({ status: 200, type: [AssignmentAttachmentResponseDto] })
  @ApiResponse({ status: 404, type: ErrorResponseDto })
  list(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtPayload,
  ): Promise<AssignmentAttachmentResponseDto[]> {
    return this.attachments.list(id, user);
  }

  @Post()
  @Roles(Role.TEACHER)
  // Streams the one `file` field to a temp file, capped at the platform upload maximum
  @UseInterceptors(ZipUploadInterceptor)
  @ApiOperation({
    summary:
      'Attach a file to an assignment or one of its steps (teacher only)',
  })
  @ApiParam({ name: 'id', type: Number })
  @ApiQuery(STEP_ID_QUERY)
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @ApiResponse({ status: 201, type: AssignmentAttachmentResponseDto })
  @ApiResponse({
    status: 400,
    description: 'No file, or a file type that is not allowed',
    type: ErrorResponseDto,
  })
  @ApiResponse({ status: 404, type: ErrorResponseDto })
  @ApiResponse({ status: 413, type: ErrorResponseDto })
  add(
    @Param('id', ParseIntPipe) id: number,
    @UploadedFile(AttachmentFilePipe) file: Express.Multer.File,
    @CurrentUser() user: JwtPayload,
    @Query('stepId', new ParseIntPipe({ optional: true }))
    stepId: number | undefined,
  ): Promise<AssignmentAttachmentResponseDto> {
    return this.attachments.add(id, file, user, stepId);
  }

  @Post('links')
  @Roles(Role.TEACHER)
  @ApiOperation({
    summary:
      'Attach a web link to an assignment or one of its steps (teacher only)',
  })
  @ApiParam({ name: 'id', type: Number })
  @ApiQuery(STEP_ID_QUERY)
  @ApiResponse({ status: 201, type: AssignmentAttachmentResponseDto })
  @ApiResponse({
    status: 400,
    description: 'Not an http(s) address',
    type: ErrorResponseDto,
  })
  @ApiResponse({ status: 404, type: ErrorResponseDto })
  addLink(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreateAttachmentLinkDto,
    @CurrentUser() user: JwtPayload,
    @Query('stepId', new ParseIntPipe({ optional: true }))
    stepId: number | undefined,
  ): Promise<AssignmentAttachmentResponseDto> {
    return this.attachments.addLink(id, dto, user, stepId);
  }

  @Get(':attachmentId/file')
  @ApiOperation({
    summary:
      'Open or download an attachment. Images and PDFs open in place unless download=true.',
  })
  @ApiParam({ name: 'id', type: Number })
  @ApiParam({ name: 'attachmentId', type: Number })
  @ApiQuery({ name: 'download', required: false, type: Boolean })
  @ApiProduces('application/octet-stream')
  @ApiResponse({ status: 200, description: 'The file' })
  @ApiResponse({ status: 404, type: ErrorResponseDto })
  async file(
    @Param('id', ParseIntPipe) id: number,
    @Param('attachmentId', ParseIntPipe) attachmentId: number,
    @Query('download', new ParseBoolPipe({ optional: true }))
    download: boolean | undefined,
    @CurrentUser() user: JwtPayload,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const file = await this.attachments.file(id, attachmentId, user);
    // Header values must be Latin-1; filename* carries the exact name
    const asciiName = file.fileName.replace(/[^\x20-\x7e]/g, '_');
    const inline = !download && isInlineType(file.mimeType);
    // The client runs on another port of the same site, so let it embed images
    res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return new StreamableFile(createReadStream(file.filePath), {
      type: file.mimeType,
      disposition: `${inline ? 'inline' : 'attachment'}; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
    });
  }

  @Delete(':attachmentId')
  @Roles(Role.TEACHER)
  @HttpCode(204)
  @ApiOperation({ summary: 'Remove an attachment (teacher only)' })
  @ApiParam({ name: 'id', type: Number })
  @ApiParam({ name: 'attachmentId', type: Number })
  @ApiResponse({ status: 204, description: 'Removed' })
  @ApiResponse({ status: 404, type: ErrorResponseDto })
  remove(
    @Param('id', ParseIntPipe) id: number,
    @Param('attachmentId', ParseIntPipe) attachmentId: number,
    @CurrentUser() user: JwtPayload,
  ): Promise<void> {
    return this.attachments.remove(id, attachmentId, user);
  }
}
