import fs from 'node:fs/promises';
import { z } from 'zod';
import { checkedPath } from '../security.mjs';
import { openProjectTasks } from '../projects/project-tasks.mjs';
import { registerProjectTaskTools } from '../projects/project-task-tools.mjs';
import { createFileIndex } from '../projects/file-index.mjs';
import { registerFileIndexTools } from '../projects/file-index-tools.mjs';

export async function openProjectTools({ stateDir, getSettings }) {
  const resolvePath = input => checkedPath(input, getSettings());
  const store = await openProjectTasks({ privateDir: stateDir, checkedPath: resolvePath });
  const index = await createFileIndex({ privateDir: stateDir, projects: store, checkedPath: resolvePath });
  const tools = [];
  function register(name, description, shape, readOnly, action) {
    const schema = z.object(shape).strict();
    const inputSchema = z.toJSONSchema(schema, { target: 'draft-07', io: 'input' });
    delete inputSchema.$schema;
    tools.push({ name, description, schema, inputSchema, kind: readOnly ? 'read' : 'write',
      async run(args) {
        const body = await action(args);
        if (body.content) return body;
        return { content: [{ type: 'text', text: JSON.stringify(body) }] };
      }
    });
  }

  registerFileIndexTools(register, index);
  registerProjectTaskTools((name, ...args) => {
    if (['project_register', 'project_context'].includes(name)) register(name, ...args);
  }, store, {});
  register('project_create', 'Create a project directory inside the authorized workspace and register it.',
    { title: z.string().trim().min(1).max(100) }, false, async ({ title }) => {
      if (/[<>:"/\\|?*\x00-\x1f]/.test(title) || /[. ]$/.test(title) || title === '..') throw new Error('Choose a simple directory name.');
      const directory = await checkedPath(title, getSettings(), { creating: true });
      if (title === '.' || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])([.]|$)/i.test(title)) throw new Error('Reserved directory name.');
      await fs.mkdir(directory, { recursive: true });
      return store.register({ path: directory, title });
    });

  return { tools, store };
}
