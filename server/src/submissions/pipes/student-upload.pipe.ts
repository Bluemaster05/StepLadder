import { BadRequestException, Injectable, PipeTransform } from "@nestjs/common";

@Injectable()
export class StudentUploadPipe implements PipeTransform {
    transform(value?: Express.Multer.File | undefined) {
        const MAXSIZE = 50 * 1024 * 1024; // 50MB
        
        if (!value) {
            return undefined;
        }

        if (value.size > MAXSIZE) {
            throw new BadRequestException("File size exceeds the maximum allowed size of 50MB");
        }
        if (!value.mimetype.startsWith('application/zip')){
            throw new BadRequestException("Invalid file type. Only ZIP files are allowed.");
        }

        return value;
    }
}