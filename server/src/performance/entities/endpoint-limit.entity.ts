import {
  Entity,
  PrimaryKey,
  Property,
  Unique,
} from '@mikro-orm/decorators/legacy';

/**
 * Time limits a platform admin set for one endpoint. Endpoints without a row use the
 * platform's slow limit and never flag requests.
 */
@Entity()
@Unique({ properties: ['method', 'route'] })
export class EndpointLimit {
  @PrimaryKey()
  id!: number;

  @Property({ type: 'text' })
  method!: string;

  // As in RequestTiming, e.g. /api/submissions/:id
  @Property({ type: 'text' })
  route!: string;

  // Used instead of the platform's slowRequestMs. Null keeps the platform's
  @Property({ type: 'integer', nullable: true })
  slowRequestMs?: number | null;

  // Requests at least this long are flagged. Null turns flagging off
  @Property({ type: 'integer', nullable: true })
  flagOverMs?: number | null;
}
