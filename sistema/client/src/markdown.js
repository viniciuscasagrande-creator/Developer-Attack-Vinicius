// Markdown → HTML seguro. Todo HTML vindo de texto de usuário passa por aqui antes de ir para a tela
// (o marked não sanitiza: <img onerror>, <script> e links javascript: passariam direto).
import { marked } from 'marked';
import DOMPurify from 'dompurify';

export const mdToHtml = text => DOMPurify.sanitize(marked.parse(String(text || '')));
