import { Dictionary, EntityManager } from "@mikro-orm/postgresql";
import { Seeder } from "@mikro-orm/seeder";
import { User } from "../users/entities/user.entity";
import { Role } from "../users/enums/role.enum";
import * as argon2d from 'argon2';

export class UserSeeder extends Seeder {
    async run (em: EntityManager, context: Dictionary){
        context.teacher = em.create(User, {
            email: 'dakota@example.com',
            role: Role.TEACHER,
            hashedPassword: await argon2d.hash('password'),
        });

        context.student = em.create(User, {
            email: 'student@example.com',
            role: Role.STUDENT,
            hashedPassword: await argon2d.hash('password'),
        })

        context.ta = em.create(User, {
            email: 'ta@example.com',
            role: Role.STUDENT,
            hashedPassword: await argon2d.hash('password'),
        })

        context.platformAdmin = em.create(User, {
            email: 'platformadmin@example.com',
            role: Role.PLATFORM_ADMIN,
            hashedPassword: await argon2d.hash('password'),
        })

        em.persist([context.teacher, context.student, context.ta, context.platformAdmin]);
    }
}