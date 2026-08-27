import { BadRequestException, Injectable, PipeTransform } from "@nestjs/common";

@Injectable()
export class GradingFilesPipe implements PipeTransform {
    transform(value?: Express.Multer.File | undefined) {
        const MAXSIZE = 500 * 1024 * 1024; // 500MB - greater for prof
        
        if (!value) {
            return undefined;
        }

        if (value.size > MAXSIZE) {
            throw new BadRequestException("File size exceeds the maximum allowed size of 500MB");
        }
        if (!value.mimetype.startsWith('application/zip')){
            throw new BadRequestException("Invalid file type. Only ZIP files are allowed.");
        }

        return value;
    }
}