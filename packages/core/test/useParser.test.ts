import { describe, it, expect } from 'vitest'
import { parseDoc } from '../src/utils/useParser'

describe('useParser', () => {
  describe('parseDoc', () => {
    it('should parse a valid GraphQL query', async () => {
      const doc = `
        query TestQuery {
          posts {
            nodes {
              id
              title
            }
          }
        }
      `
      const result = await parseDoc(doc)
      expect(result).toHaveLength(1)
      expect(result[0]?.name).toBe('TestQuery')
      expect(result[0]?.operation).toBe('query')
      expect(result[0]?.nodes).toContain('posts')
    })

    it('should parse queries with fragments', async () => {
      const doc = `
        query PostsQuery {
          posts {
            nodes {
              ...PostFragment
            }
          }
        }
      `
      const result = await parseDoc(doc)
      expect(result).toHaveLength(1)
      expect(result[0]?.fragments).toContain('PostFragment')
    })

    it('should throw error for empty document', async () => {
      await expect(parseDoc('')).rejects.toThrow('Invalid GraphQL document')
    })

    it('should throw error for null/undefined document', async () => {
      await expect(parseDoc(null as unknown as string)).rejects.toThrow('Invalid GraphQL document')
    })

    it('should throw error for query without name', async () => {
      const doc = `
        query {
          posts {
            nodes {
              id
            }
          }
        }
      `
      await expect(parseDoc(doc)).rejects.toThrow('missing a name')
    })

    it('should throw error for malformed GraphQL', async () => {
      const doc = `
        query InvalidQuery {
          posts {
            nodes
        }
      `
      await expect(parseDoc(doc)).rejects.toThrow('Failed to parse GraphQL document')
    })

    it('should parse multiple queries in one document', async () => {
      const doc = `
        query FirstQuery {
          posts {
            nodes {
              id
            }
          }
        }

        query SecondQuery {
          pages {
            nodes {
              id
            }
          }
        }
      `
      const result = await parseDoc(doc)
      expect(result).toHaveLength(2)
      expect(result[0]?.name).toBe('FirstQuery')
      expect(result[1]?.name).toBe('SecondQuery')
    })

    it('should handle queries with variables', async () => {
      const doc = `
        query PostById($id: ID!) {
          post(id: $id) {
            id
            title
          }
        }
      `
      const result = await parseDoc(doc)
      expect(result).toHaveLength(1)
      expect(result[0]?.name).toBe('PostById')
    })

    it('should parse mutations', async () => {
      const doc = `
        mutation Login($username: String!, $password: String!) {
          login(input: { username: $username, password: $password }) {
            authToken
            refreshToken
          }
        }
      `
      const result = await parseDoc(doc)
      expect(result).toHaveLength(1)
      expect(result[0]?.name).toBe('Login')
      expect(result[0]?.operation).toBe('mutation')
    })

    it('should handle mixed queries and mutations', async () => {
      const doc = `
        query GetUser {
          viewer {
            id
            name
          }
        }

        mutation UpdateUser($name: String!) {
          updateUser(input: { name: $name }) {
            user {
              id
              name
            }
          }
        }
      `
      const result = await parseDoc(doc)
      expect(result).toHaveLength(2)
      expect(result[0]?.operation).toBe('query')
      expect(result[1]?.operation).toBe('mutation')
    })

    it('should handle deeply nested selections', async () => {
      const doc = `
        query DeepQuery {
          posts {
            nodes {
              author {
                node {
                  name
                }
              }
            }
          }
        }
      `
      const result = await parseDoc(doc)
      expect(result).toHaveLength(1)
      expect(result[0]?.nodes).toContain('posts')
    })

    it('should handle multiple fragments', async () => {
      const doc = `
        query PostWithFragments {
          post(id: "1") {
            ...PostFields
            ...AuthorFields
            ...MediaFields
          }
        }
      `
      const result = await parseDoc(doc)
      expect(result).toHaveLength(1)
      expect(result[0]?.fragments).toContain('PostFields')
      expect(result[0]?.fragments).toContain('AuthorFields')
      expect(result[0]?.fragments).toContain('MediaFields')
    })

    it('should handle whitespace-only document', async () => {
      const doc = `

      `
      await expect(parseDoc(doc)).rejects.toThrow('Invalid GraphQL document')
    })

    it('should detect connection pattern (pageInfo + nodes as siblings)', async () => {
      const doc = `
        query PaginatedPosts($first: Int, $after: String) {
          posts(first: $first, after: $after) {
            pageInfo {
              hasNextPage
              endCursor
            }
            nodes {
              ...PostFragment
            }
          }
        }
      `
      const result = await parseDoc(doc)
      expect(result).toHaveLength(1)
      expect(result[0]?.hasPageInfo).toBe(true)
      expect(result[0]?.nodes).toEqual(['posts'])
      expect(result[0]?.fragments).toContain('PostFragment')
    })

    it('should not set hasPageInfo when pageInfo is absent', async () => {
      const doc = `
        query Posts {
          posts {
            nodes {
              ...PostFragment
            }
          }
        }
      `
      const result = await parseDoc(doc)
      expect(result[0]?.hasPageInfo).toBeFalsy()
    })

    it('should not set hasPageInfo when nodes is absent', async () => {
      const doc = `
        query PostsEdges {
          posts {
            pageInfo {
              hasNextPage
            }
            edges {
              node {
                id
              }
            }
          }
        }
      `
      const result = await parseDoc(doc)
      expect(result[0]?.hasPageInfo).toBeFalsy()
    })

    it('should throw specific error for fragment-only document', async () => {
      const doc = `
        fragment PostFields on Post {
          id
          title
        }
      `
      const result = await parseDoc(doc)
      // Fragment definitions are filtered out, so result should be empty
      expect(result).toHaveLength(0)
    })

    // Issue #247: a detail fragment spreads the list fragment and only adds
    // the delta. The query must resolve to the detail fragment alone, so the
    // composable is typed as EventFullFragment (which includes Event's fields).
    it('should type a query by its composed detail fragment, not the fragments it spreads', async () => {
      const doc = `
        fragment Event on Event {
          title
          eventDetails { eventStartDatetime }
        }
        fragment EventFull on Event {
          ...Event
          content
          eventDetails { eventLocation }
        }
        query EventBySlug($slug: ID!) {
          event(id: $slug, idType: SLUG) {
            ...EventFull
          }
        }
      `
      const result = await parseDoc(doc)
      expect(result).toHaveLength(1)
      expect(result[0]?.name).toBe('EventBySlug')
      expect(result[0]?.nodes).toEqual(['event'])
      expect(result[0]?.fragments).toEqual(['EventFull'])
      expect(result[0]?.hasInlineFields).toBeFalsy()
    })
  })
})
