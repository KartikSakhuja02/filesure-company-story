import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { CompanyPage } from '../src/ui/CompanyPage'
import { reportFor } from './helpers'

/** The whole report page for a company, as markup. The app itself starts with no company, so there is no page until one is chosen. */
export const page = (input: unknown) => renderToStaticMarkup(createElement(CompanyPage, { report: reportFor(input), file: null, onChange: () => {}, onStartOver: () => {} }))
