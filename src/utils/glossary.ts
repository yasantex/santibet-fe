/**
 * What key betting terms mean, for the info icons (InfoTip) beside them.
 * One place, so Product can review the wording. Keep each to a sentence or
 * two of plain language.
 */
export const TERM_TIPS = {
  // My bets / portfolio tabs
  openBets:
    'Bets that are placed and still waiting for a result. Some can be cashed out before then.',
  pendingOrders:
    'Bets that aren’t fully placed yet, like Peer bets waiting for another player to match them. You can cancel the part that hasn’t matched.',
  settledBets: 'Bets that have a result: won, lost, refunded or cashed out.',

  // Ways to bet
  house:
    'You bet against SantiBet at the odds shown. Your payout is fixed when the bet is accepted, with no waiting for another player.',
  peer: 'You bet against other players and choose your own odds. Your bet only goes through once it’s matched. Any part still waiting isn’t a bet yet, so it can’t win or be settled. Peer bets are single bets, not combos.',
  prediction: 'Bet on the result at the price shown.',

  // Market tables
  houseTable:
    'Bet directly with SantiBet at these odds. Your payout is fixed when the bet is accepted.',
  peerOddsTable:
    'Odds other players are offering. SantiBet doesn’t take the other side.',
  peerPricesTable:
    'Prices other players are offering. SantiBet never takes the other side.',
  peerBid: 'What other players are waiting to pay. Sell shares you hold with Cash Out.',

  // Peer back/lay slip
  back: 'Back: you win if this happens.',
  lay: 'Lay: you win if this doesn’t happen. You take another player’s back bet and cover their winnings.',
  yourOdds:
    'The odds you want. If another player accepts them, your bet matches. If not, it waits.',
  backersStake:
    'What the other player stakes. If it doesn’t happen, this is what you win.',
  liability:
    'What you’d pay out if it happens. It’s held from your balance until the bet is settled.',
  keepWaiting:
    'Any part that doesn’t match now stays open until another player matches it or the market closes. You can cancel it at any time.',
  cancelUnmatched:
    'Only the part that matches now is placed. The rest is cancelled and the money comes straight back.',
  commission: 'Taken from your profit only, and only if you win.',

  // Peer share slip
  yourPrice:
    'The most you’ll pay per share. A lower price means more profit if it wins, but it may take longer to match.',
  matchedNow:
    'How much matches straight away with what’s on offer. What’s left follows your choice below.',
  purchaseFee: 'A small fee added on top of your stake when you buy shares.',
} as const

/** Shares pay a fixed amount each if they win. */
export const sharesTip = (payoutPerShare: string) =>
  `How many shares your stake buys at your price. Each winning share pays ${payoutPerShare}.`
