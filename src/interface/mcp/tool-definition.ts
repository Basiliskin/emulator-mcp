import { z } from 'zod';

export interface ToolRunContext {
  readonly signal: AbortSignal | undefined;
}

export class ToolOutputWithPng {
  constructor(
    readonly data: object,
    readonly png: Uint8Array,
  ) {}
}

export interface ToolDefinition {
  readonly name: string;
  readonly description: string;
  readonly inputShape: z.ZodRawShape;
  readonly run: (input: Record<string, unknown>, context: ToolRunContext) => Promise<object>;
}

export function defineTool<Shape extends z.ZodRawShape>(definition: {
  readonly name: string;
  readonly description: string;
  readonly inputShape: Shape;
  readonly run: (input: z.infer<z.ZodObject<Shape>>, context: ToolRunContext) => Promise<object>;
}): ToolDefinition {
  const schema = z.object(definition.inputShape);
  return {
    name: definition.name,
    description: definition.description,
    inputShape: definition.inputShape,
    run: (input, context) => definition.run(schema.parse(input), context),
  };
}
