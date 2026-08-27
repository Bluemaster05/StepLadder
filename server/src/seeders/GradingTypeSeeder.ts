import { Dictionary, EntityManager } from "@mikro-orm/core";
import { Seeder } from "@mikro-orm/seeder";
import { GradingType } from "../grading-type/entities/grading-type.entity";
import { GradingTypeEnum } from "../grading-type/enums/gradingType.enum";

export class GradingTypeSeeder extends Seeder{
    async run(em: EntityManager, context: Dictionary) {
        context.autoGradingType = em.create(GradingType, {
            type: GradingTypeEnum.AUTOGRADE,
        });
        context.checkoffGradingType = em.create(GradingType, {
            type: GradingTypeEnum.CHECKOFF,
        });
        context.noneGradingType = em.create(GradingType, {
            type: GradingTypeEnum.NONE,
        });
        em.persist([context.autoGradingType, context.checkoffGradingType, context.noneGradingType]);
    }
}