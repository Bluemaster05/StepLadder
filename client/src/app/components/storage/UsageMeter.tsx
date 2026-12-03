import storageStyles from './storage.module.css';
import { formatBytes, percentOf, type DiskSpaceDto } from './types';

export interface MeterSegment {
  label: string;
  bytes: number;
  /** Which colour the segment uses */
  tone: 'main' | 'second' | 'other';
}

export interface UsageMeterProps {
  title: string;
  /** Where it is, e.g. the folder or Docker's data root */
  location: string | null;
  segments: MeterSegment[];
  /** The disk, when its space is known */
  disk: DiskSpaceDto | null;
  /** Shown when the disk's size isn't known */
  unknownNote?: string;
}

const TONE_CLASS: Record<MeterSegment['tone'], string> = {
  main: storageStyles.toneMain,
  second: storageStyles.toneSecond,
  other: storageStyles.toneOther,
};

/**
 * A linear meter: how much of a disk is used, split into what StepLadder uses and
 * everything else, with free space as the empty part.
 */
export function UsageMeter({ title, location, segments, disk, unknownNote }: UsageMeterProps) {
  const ours = segments.reduce((t, s) => t + s.bytes, 0);
  const used = disk ? Math.max(disk.usedBytes, ours) : ours;
  const freeBytes = disk?.freeBytes ?? 0;
  // What can be used: in use plus what can still be written (reserved space left out, and a
  // virtual disk capped by the drive its file sits on)
  const totalBytes = used + freeBytes;
  const known = disk !== null && totalBytes > 0;
  // Without a disk size the bar shows each segment's share of StepLadder's own use
  const scale = known ? totalBytes : ours;
  const shown: MeterSegment[] = known
    ? [...segments, { label: 'Everything else on the disk', bytes: Math.max(0, used - ours), tone: 'other' }]
    : segments;

  return (
    <div className={storageStyles.meter}>
      <div className={storageStyles.meterHeader}>
        <span className={storageStyles.meterTitle}>{title}</span>
        <span className={storageStyles.meterSummary}>
          {known ? (
            <>
              <strong>{formatBytes(used)}</strong> used of {formatBytes(totalBytes)} ·{' '}
              {formatBytes(freeBytes)} free ({Math.round(percentOf(used, totalBytes))}% used)
            </>
          ) : (
            <>
              <strong>{formatBytes(ours)}</strong> · {unknownNote ?? 'Free space unknown'}
            </>
          )}
        </span>
      </div>
      <div
        className={storageStyles.meterTrack}
        role="meter"
        aria-label={title}
        aria-valuemin={0}
        aria-valuemax={known ? totalBytes : ours}
        aria-valuenow={used}
        aria-valuetext={known ? `${formatBytes(used)} of ${formatBytes(totalBytes)} used` : formatBytes(ours)}
      >
        {shown.map((segment) => (
          <div
            key={segment.label}
            className={`${storageStyles.meterSegment} ${TONE_CLASS[segment.tone]}`}
            style={{ width: `${percentOf(segment.bytes, scale)}%` }}
            title={`${segment.label}: ${formatBytes(segment.bytes)}`}
          />
        ))}
      </div>
      <ul className={storageStyles.meterLegend}>
        {shown.map((segment) => (
          <li key={segment.label}>
            <span className={`${storageStyles.legendSwatch} ${TONE_CLASS[segment.tone]}`} aria-hidden="true" />
            {segment.label} <strong>{formatBytes(segment.bytes)}</strong>
          </li>
        ))}
        {known && (
          <li>
            <span className={`${storageStyles.legendSwatch} ${storageStyles.toneFree}`} aria-hidden="true" />
            Free <strong>{formatBytes(freeBytes)}</strong>
          </li>
        )}
      </ul>
      {disk?.limitedByHostPath && (
        <p className={storageStyles.meterNote}>
          Docker&apos;s virtual disk could grow to {formatBytes(disk.totalBytes)}, but it&apos;s a file on a drive with{' '}
          {formatBytes(disk.freeBytes)} free, so that&apos;s the real limit.
        </p>
      )}
      {location && <span className={storageStyles.meterLocation}>{location}</span>}
    </div>
  );
}
