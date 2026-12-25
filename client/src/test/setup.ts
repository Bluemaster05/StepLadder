import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

afterEach(cleanup);

// jsdom doesn't lay pages out, so it leaves these out of Range. The rich text editor calls them
// a frame after a click, to scroll to the cursor
Range.prototype.getClientRects = () => document.createElement('div').getClientRects();
Range.prototype.getBoundingClientRect = () => new DOMRect();
