import { Role } from "../../users/enums/role.enum";


export interface JwtPayload {
    id: number;
    email: string;
    role: Role;
}