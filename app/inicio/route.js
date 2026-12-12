import html from '../entrada.html?raw';
import { protectedHtml } from '../../lib/protected-html.mjs';
export const GET = request => protectedHtml(request,html);
