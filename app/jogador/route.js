import html from '../jogador-content.html?raw';
import { protectedHtml } from '../../lib/protected-html.mjs';
export const GET = request => protectedHtml(request,html);
