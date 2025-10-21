(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-INVALID-PROPOSAL-ID u101)
(define-constant ERR-INVALID-VOTE-AMOUNT u102)
(define-constant ERR-VOTING-CLOSED u103)
(define-constant ERR-INSUFFICIENT-BALANCE u104)
(define-constant ERR-PROPOSAL-NOT-FOUND u105)
(define-constant ERR-QUORUM-NOT-MET u106)
(define-constant ERR-ALREADY-VOTED u107)
(define-constant ERR-INVALID-QUADRATIC-COST u108)
(define-constant ERR-INVALID-START-TIME u109)
(define-constant ERR-INVALID-DURATION u110)
(define-constant ERR-INVALID-QUORUM u111)
(define-constant ERR-INVALID-THRESHOLD u112)
(define-constant ERR-PROPOSAL-ALREADY-EXECUTED u113)
(define-constant ERR-INVALID-TOKEN-CONTRACT u114)
(define-constant ERR-INVALID-TREASURY-CONTRACT u115)
(define-constant ERR-TRANSFER-FAILED u116)
(define-constant ERR-INVALID-MAX-VOTES u117)
(define-constant ERR-INVALID-MIN-VOTES u118)
(define-constant ERR-VOTE-NOT-ALLOWED u119)
(define-constant ERR-INVALID-STATUS u120)

(define-data-var next-vote-id uint u0)
(define-data-var quorum-percentage uint u50)
(define-data-var voting-duration uint u144)
(define-data-var token-contract principal 'SP000000000000000000002Q6VF78)
(define-data-var treasury-contract principal 'SP000000000000000000002Q6VF78)
(define-data-var max-votes-per-user uint u100)
(define-data-var min-votes-per-proposal uint u1)
(define-data-var admin principal tx-sender)

(define-map proposals
  uint
  {
    creator: principal,
    description: (string-utf8 256),
    start-time: uint,
    end-time: uint,
    yes-votes: uint,
    no-votes: uint,
    quorum-required: uint,
    threshold: uint,
    executed: bool,
    status: bool,
    budget-requested: uint
  }
)

(define-map votes
  { proposal-id: uint, voter: principal }
  {
    vote-amount: uint,
    direction: bool,
    timestamp: uint
  }
)

(define-map user-vote-counts
  { proposal-id: uint, voter: principal }
  uint
)

(define-read-only (get-proposal (id uint))
  (map-get? proposals id)
)

(define-read-only (get-vote (proposal-id uint) (voter principal))
  (map-get? votes { proposal-id: proposal-id, voter: voter })
)

(define-read-only (get-user-vote-count (proposal-id uint) (voter principal))
  (default-to u0 (map-get? user-vote-counts { proposal-id: proposal-id, voter: voter }))
)

(define-read-only (calculate-quadratic-cost (votes uint))
  (pow votes u2)
)

(define-private (validate-proposal-id (id uint))
  (if (> id u0)
    (ok true)
    (err ERR-INVALID-PROPOSAL-ID))
)

(define-private (validate-vote-amount (amount uint))
  (if (and (> amount u0) (<= amount (var-get max-votes-per-user)))
    (ok true)
    (err ERR-INVALID-VOTE-AMOUNT))
)

(define-private (validate-voting-period (proposal { creator: principal, description: (string-utf8 256), start-time: uint, end-time: uint, yes-votes: uint, no-votes: uint, quorum-required: uint, threshold: uint, executed: bool, status: bool, budget-requested: uint }))
  (if (and (>= block-height (get start-time proposal)) (<= block-height (get end-time proposal)))
    (ok true)
    (err ERR-VOTING-CLOSED))
)

(define-private (validate-quorum (quorum uint))
  (if (and (> quorum u0) (<= quorum u100))
    (ok true)
    (err ERR-INVALID-QUORUM))
)

(define-private (validate-threshold (threshold uint))
  (if (> threshold u0)
    (ok true)
    (err ERR-INVALID-THRESHOLD))
)

(define-private (validate-start-time (time uint))
  (if (>= time block-height)
    (ok true)
    (err ERR-INVALID-START-TIME))
)

(define-private (validate-duration (dur uint))
  (if (> dur u0)
    (ok true)
    (err ERR-INVALID-DURATION))
)

(define-private (validate-budget (budget uint))
  (if (>= budget u0)
    (ok true)
    (err ERR-INVALID-CONTRIB-AMOUNT))
)

(define-private (is-admin (caller principal))
  (is-eq caller (var-get admin))
)

(define-public (set-quorum-percentage (new-quorum uint))
  (begin
    (asserts! (is-admin tx-sender) (err ERR-NOT-AUTHORIZED))
    (try! (validate-quorum new-quorum))
    (var-set quorum-percentage new-quorum)
    (ok true)
  )
)

(define-public (set-voting-duration (new-duration uint))
  (begin
    (asserts! (is-admin tx-sender) (err ERR-NOT-AUTHORIZED))
    (try! (validate-duration new-duration))
    (var-set voting-duration new-duration)
    (ok true)
  )
)

(define-public (set-token-contract (new-contract principal))
  (begin
    (asserts! (is-admin tx-sender) (err ERR-NOT-AUTHORIZED))
    (var-set token-contract new-contract)
    (ok true)
  )
)

(define-public (set-treasury-contract (new-contract principal))
  (begin
    (asserts! (is-admin tx-sender) (err ERR-NOT-AUTHORIZED))
    (var-set treasury-contract new-contract)
    (ok true)
  )
)

(define-public (create-proposal (description (string-utf8 256)) (start-time uint) (duration uint) (quorum uint) (threshold uint) (budget uint))
  (let ((id (var-get next-vote-id)))
    (try! (validate-start-time start-time))
    (try! (validate-duration duration))
    (try! (validate-quorum quorum))
    (try! (validate-threshold threshold))
    (try! (validate-budget budget))
    (map-set proposals id
      {
        creator: tx-sender,
        description: description,
        start-time: start-time,
        end-time: (+ start-time duration),
        yes-votes: u0,
        no-votes: u0,
        quorum-required: quorum,
        threshold: threshold,
        executed: false,
        status: true,
        budget-requested: budget
      }
    )
    (var-set next-vote-id (+ id u1))
    (print { event: "proposal-created", id: id })
    (ok id)
  )
)

(define-public (vote-on-proposal (proposal-id uint) (vote-amount uint) (direction bool))
  (let ((proposal-opt (map-get? proposals proposal-id)))
    (match proposal-opt proposal
      (begin
        (try! (validate-proposal-id proposal-id))
        (try! (validate-vote-amount vote-amount))
        (try! (validate-voting-period proposal))
        (asserts! (is-none (get-vote proposal-id tx-sender)) (err ERR-ALREADY-VOTED))
        (let ((cost (calculate-quadratic-cost vote-amount))
              (token-principal (var-get token-contract)))
          (try! (contract-call? token-principal transfer cost tx-sender (as-contract tx-sender) none))
          (if direction
            (map-set proposals proposal-id (merge proposal { yes-votes: (+ (get yes-votes proposal) vote-amount) }))
            (map-set proposals proposal-id (merge proposal { no-votes: (+ (get no-votes proposal) vote-amount) }))
          )
          (map-set votes { proposal-id: proposal-id, voter: tx-sender }
            { vote-amount: vote-amount, direction: direction, timestamp: block-height }
          )
          (map-set user-vote-counts { proposal-id: proposal-id, voter: tx-sender } vote-amount)
          (print { event: "vote-cast", proposal-id: proposal-id, voter: tx-sender, amount: vote-amount, direction: direction })
          (ok true)
        )
      )
      (err ERR-PROPOSAL-NOT-FOUND)
    )
  )
)

(define-public (execute-proposal (proposal-id uint))
  (let ((proposal-opt (map-get? proposals proposal-id)))
    (match proposal-opt proposal
      (begin
        (asserts! (> block-height (get end-time proposal)) (err ERR-VOTING-CLOSED))
        (asserts! (not (get executed proposal)) (err ERR-PROPOSAL-ALREADY-EXECUTED))
        (let ((total-votes (+ (get yes-votes proposal) (get no-votes proposal)))
              (quorum-required (* total-votes (get quorum-required proposal) / u100)))
          (asserts! (>= total-votes quorum-required) (err ERR-QUORUM-NOT-MET))
          (asserts! (>= (get yes-votes proposal) (get threshold proposal)) (err ERR-INVALID-THRESHOLD))
          (let ((treasury (var-get treasury-contract))
                (budget (get budget-requested proposal)))
            (try! (as-contract (contract-call? treasury release-funds budget (get creator proposal))))
            (map-set proposals proposal-id (merge proposal { executed: true, status: false }))
            (print { event: "proposal-executed", id: proposal-id })
            (ok true)
          )
        )
      )
      (err ERR-PROPOSAL-NOT-FOUND)
    )
  )
)

(define-public (get-proposal-count)
  (ok (var-get next-vote-id))
)

(define-public (has-voted (proposal-id uint) (voter principal))
  (ok (is-some (get-vote proposal-id voter)))
)