import { describe, it, expect, beforeEach } from 'vitest'
import { fileURLToPath } from 'node:url'
import { OperationTypeNode } from 'graphql'
import type { WPNuxtContext } from '../src/types/queries'
import { prepareContext } from '../src/generate'
import { initLogger } from '../src/utils/index'
import { parseDoc } from '../src/utils/useParser'

const __dirname = fileURLToPath(new URL('.', import.meta.url))

describe('generate', () => {
  beforeEach(() => {
    // Initialize logger for tests
    initLogger(false)
  })

  describe('prepareContext', () => {
    it('should generate imports for queries', async () => {
      const ctx: WPNuxtContext = {
        fns: [
          {
            name: 'Posts',
            operation: OperationTypeNode.QUERY,
            nodes: ['posts', 'nodes'],
            fragments: ['Post'], params: {}
          }
        ],
        fnImports: [],
        composablesPrefix: 'use'
      }

      await prepareContext(ctx)

      expect(ctx.generateImports).toBeDefined()
      const imports = ctx.generateImports!()

      expect(imports).toContain('usePosts')
      expect(imports).not.toContain('useLazyPosts') // lazy variants removed, use { lazy: true } option instead
      expect(imports).toContain('useWPContent(\'Posts\'')
    })

    it('should generate imports for mutations', async () => {
      const ctx: WPNuxtContext = {
        fns: [
          {
            name: 'Login',
            operation: OperationTypeNode.MUTATION,
            nodes: [],
            fragments: [], params: {}
          }
        ],
        fnImports: [],
        composablesPrefix: 'use'
      }

      await prepareContext(ctx)

      const imports = ctx.generateImports!()

      expect(imports).toContain('useMutationLogin')
      expect(imports).toContain('wpMutation(\'Login\'')
      expect(imports).toContain(`import { wpMutation } from '#wpnuxt-internal'`)
    })

    it('should generate type declarations', async () => {
      const ctx: WPNuxtContext = {
        fns: [
          {
            name: 'Posts',
            operation: OperationTypeNode.QUERY,
            nodes: ['posts', 'nodes'],
            fragments: ['Post'], params: {}
          }
        ],
        fnImports: [],
        composablesPrefix: 'use'
      }

      await prepareContext(ctx)

      expect(ctx.generateDeclarations).toBeDefined()
      const declarations = ctx.generateDeclarations!()

      expect(declarations).toContain('PostsQueryVariables')
      expect(declarations).toContain('PostFragment')
      expect(declarations).toContain('WPContentOptions')
      expect(declarations).toContain('WPContentResult')
    })

    it('should register auto-imports for queries', async () => {
      const ctx: WPNuxtContext = {
        fns: [
          {
            name: 'Posts',
            operation: OperationTypeNode.QUERY,
            nodes: ['posts', 'nodes'],
            fragments: ['Post'], params: {}
          }
        ],
        fnImports: [],
        composablesPrefix: 'use'
      }

      await prepareContext(ctx)

      expect(ctx.fnImports).toHaveLength(1) // only usePosts (lazy variants removed)
      expect(ctx.fnImports).toContainEqual({ from: '#wpnuxt', name: 'usePosts' })
    })

    it('should handle multiple queries and mutations', async () => {
      const ctx: WPNuxtContext = {
        fns: [
          {
            name: 'Posts',
            operation: OperationTypeNode.QUERY,
            nodes: ['posts', 'nodes'],
            fragments: ['Post'], params: {}
          },
          {
            name: 'Pages',
            operation: OperationTypeNode.QUERY,
            nodes: ['pages', 'nodes'],
            fragments: ['Page'], params: {}
          },
          {
            name: 'CreatePost',
            operation: OperationTypeNode.MUTATION,
            nodes: [],
            fragments: [], params: {}
          }
        ],
        fnImports: [],
        composablesPrefix: 'use'
      }

      await prepareContext(ctx)

      const imports = ctx.generateImports!()

      // Should have query composables (no lazy variants)
      expect(imports).toContain('usePosts')
      expect(imports).not.toContain('useLazyPosts')
      expect(imports).toContain('usePages')
      expect(imports).not.toContain('useLazyPages')

      // Should have mutation composable
      expect(imports).toContain('useMutationCreatePost')

      // Should register all imports (no lazy variants)
      expect(ctx.fnImports).toHaveLength(3) // 2 queries + 1 mutation
    })

    it('should handle empty context', async () => {
      const ctx: WPNuxtContext = {
        fns: [],
        fnImports: [],
        composablesPrefix: 'use'
      }

      await prepareContext(ctx)

      expect(ctx.generateImports!()).toBe('')
      expect(ctx.fnImports).toHaveLength(0)
    })

    it('should handle fragments with array suffix for nodes', async () => {
      const ctx: WPNuxtContext = {
        fns: [
          {
            name: 'Posts',
            operation: OperationTypeNode.QUERY,
            nodes: ['posts', 'nodes'],
            fragments: ['Post'], params: {}
          }
        ],
        fnImports: [],
        composablesPrefix: 'use'
      }

      await prepareContext(ctx)

      const declarations = ctx.generateDeclarations!()

      // Should have array suffix for nodes, wrapped with WithImagePath
      expect(declarations).toContain('WithImagePath<PostFragment>[]')
    })

    it('should handle query without fragments', async () => {
      const ctx: WPNuxtContext = {
        fns: [
          {
            name: 'GeneralSettings',
            operation: OperationTypeNode.QUERY,
            nodes: ['generalSettings'],
            fragments: [], params: {}
          }
        ],
        fnImports: [],
        composablesPrefix: 'use'
      }

      await prepareContext(ctx)

      const declarations = ctx.generateDeclarations!()

      // Should use root query type with path accessor when no fragments
      expect(declarations).toContain('NonNullable<GeneralSettingsRootQuery>[\'generalSettings\']')
      expect(declarations).toContain('GeneralSettingsRootQuery')
      expect(declarations).not.toContain(': any')
    })

    // Issue #247: a detail fragment that spreads the list fragment
    // (`fragment EventFull on Event { ...Event content }`) is typed by its own
    // fragment type, which nuxt-graphql-middleware generates including the
    // spread fields. The list fragment type must not leak into the composable.
    it('should type a query using a composed detail fragment by that fragment', async () => {
      const fns = await parseDoc(`
        fragment Event on Event { title }
        fragment EventFull on Event {
          ...Event
          content
        }
        query Events { events { nodes { ...Event } } }
        query EventBySlug($slug: ID!) {
          event(id: $slug, idType: SLUG) { ...EventFull }
        }
      `)
      const ctx: WPNuxtContext = { fns, fnImports: [], composablesPrefix: 'use' }

      await prepareContext(ctx)

      const declarations = ctx.generateDeclarations!()
      expect(declarations).toContain('useEvents: (params?: MaybeRefOrGetter<EventsQueryVariables>, options?: WPContentOptions) => WPContentResult<WithImagePath<EventFragment>[]>')
      expect(declarations).toContain('useEventBySlug: (params?: MaybeRefOrGetter<EventBySlugQueryVariables>, options?: WPContentOptions) => WPContentResult<WithImagePath<EventFullFragment>>')
      expect(ctx.referencedTypes).toEqual(expect.arrayContaining(['EventFragment', 'EventFullFragment']))
      expect(ctx.generateImports!()).toContain('useEventBySlug = (params, options) => useWPContent(\'EventBySlug\', [\'event\']')
    })
  })
})
