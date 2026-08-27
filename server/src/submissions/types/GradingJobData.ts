import { SubmissionTypeEnum } from "../../submission-type/enums/SubmissionType.enum";

export interface GradingJobData {
    type: SubmissionTypeEnum;
    content: string; //either text content or file path depending on type.
    instructorCodeName: string; //code provided by instructor for grading.
    submissionId: number; 
}