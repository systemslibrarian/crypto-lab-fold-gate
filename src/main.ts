import './styles.css'
import { mountFoldGateChallenge } from './student-challenge'
import { mountApp } from './ui/app'

mountApp(document.querySelector<HTMLElement>('#app'))

const challenge = document.getElementById('challenge')
if (challenge) {
  mountFoldGateChallenge(challenge)
  /**
   * The panel is drawn by this script, so the browser cannot scroll to it on its own when the page
   * opens at #challenge. The two other names were used by earlier catalog links.
   */
  const openChallengeLink = (): void => {
    if (!['#challenge', '#student-adversary', '#attack-challenge'].includes(location.hash)) return
    if (location.hash !== '#challenge') history.replaceState(null, '', `${location.pathname}${location.search}#challenge`)
    challenge.scrollIntoView({ block: 'start' })
  }
  openChallengeLink()
  window.addEventListener('hashchange', openChallengeLink)
}
