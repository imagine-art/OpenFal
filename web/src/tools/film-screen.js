import { connect } from './omniclip.js'
import '@fontsource-variable/inter'
import './film-screen.css'

if (window.frameElement?.openFilm) window.frameElement.openFilm(connect)
else location.replace('./#tools/text-to-video')
