import { useLocation } from 'react-router'
import Seo from './Seo'
import { BROWSE_SORT_TITLES, NOINDEX_PREFIXES, findStaticRoute } from './site'

/**
 * Tags for the fixed routes in `STATIC_ROUTES`, plus `noindex` for private
 * prefixes. Renders nothing elsewhere: dynamic pages (markets, events,
 * categories, admin pages) and the 404 render their own `<Seo>`.
 */
const RouteSeo = () => {
  const { pathname, search } = useLocation()
  const route = findStaticRoute(pathname)

  if (route) {
    // The header's Trending / Breaking / Upcoming are /browse?sort=…
    const sortTitle =
      route.path === '/browse'
        ? BROWSE_SORT_TITLES[new URLSearchParams(search).get('sort') ?? '']
        : undefined
    return (
      <Seo
        title={route.path === '/' ? undefined : (sortTitle ?? route.title)}
        description={route.description}
        path={route.path}
        noindex={route.noindex}
      />
    )
  }
  if (NOINDEX_PREFIXES.some((p) => pathname.startsWith(p))) {
    return <Seo noindex />
  }
  return null
}

export default RouteSeo
