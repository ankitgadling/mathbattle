import { useEffect, useState } from 'react'
import axios from 'axios'

const API = '/api'

function App() {
  const [name, setName] = useState('')
  const [gameCode, setGameCode] = useState('')
  const [joined, setJoined] = useState(false)

  const [question, setQuestion] = useState(null)
  const [answer, setAnswer] = useState('')

  const [players, setPlayers] = useState([])

  const [status, setStatus] = useState('waiting')

  const [timeLeft, setTimeLeft] = useState(120)

  const [startedAt, setStartedAt] = useState(null)
  const [duration, setDuration] = useState(120)

  const [error, setError] = useState('')

  const [winner, setWinner] = useState(null)

  const createGame = async () => {
    try {
      setError('')

      const res = await axios.post(
        `${API}/games/create`,
        { name }
      )

      setGameCode(res.data.game_code)
      setJoined(true)

    } catch (err) {
      setError('Failed to create game')
    }
  }

  const joinGame = async () => {
    try {
      setError('')

      await axios.post(
        `${API}/games/${gameCode}/join`,
        { name }
      )

      setJoined(true)

    } catch (err) {
      setError(
        err.response?.data?.detail ||
        'Failed to join game'
      )
    }
  }

  const startGame = async () => {
    try {
      await axios.post(
        `${API}/games/${gameCode}/start`
      )

      await fetchPlayers()
      await fetchQuestion()

    } catch (err) {
      setError('Failed to start game')
    }
  }

  const fetchQuestion = async () => {
    try {
      const res = await axios.get(
        `${API}/games/${gameCode}/question`
      )

      if (res.data.question) {
        setQuestion(res.data)
      }

    } catch (err) {
      console.log(err)
    }
  }

  const submitAnswer = async () => {
    if (
      !answer ||
      !question ||
      status !== 'started'
    ) {
      return
    }

    try {
      await axios.post(
        `${API}/games/${gameCode}/answer`,
        {
          name,
          answer: parseInt(answer),
          correct_answer: question.answer
        }
      )

      setAnswer('')

      await fetchPlayers()

      const res = await axios.get(
        `${API}/games/${gameCode}/question`
      )

      if (res.data.question) {
        setQuestion(res.data)
      }

    } catch (err) {
      console.log(err)
    }
  }

  const fetchPlayers = async () => {
    try {
      const res = await axios.get(
        `${API}/games/${gameCode}`
      )

      setPlayers(res.data.players)
      setStatus(res.data.status)

      if (res.data.started_at) {
        setStartedAt(res.data.started_at)
        setDuration(res.data.duration_seconds)
      }

      if (
        res.data.status === 'finished' &&
        res.data.players.length > 0
      ) {
        setWinner(res.data.players[0])
      }

    } catch (err) {
      console.log(err)
    }
  }

  useEffect(() => {
    if (!joined) return

    fetchPlayers()

    const interval = setInterval(() => {
      fetchPlayers()
    }, 1000)

    return () => clearInterval(interval)

  }, [joined])

  useEffect(() => {
    if (
      status === 'started' &&
      !question
    ) {
      fetchQuestion()
    }
  }, [status])

  useEffect(() => {
    if (!startedAt || status !== 'started') return

    const interval = setInterval(() => {
      const started = new Date(
        startedAt + 'Z'
      ).getTime()

      const now = new Date().getTime()

      const elapsed = Math.floor(
        (now - started) / 1000
      )

      const remaining = Math.max(
        0,
        duration - elapsed
      )

      setTimeLeft(remaining)

      if (remaining <= 0) {
        clearInterval(interval)
        fetchPlayers()
      }

    }, 1000)

    return () => clearInterval(interval)

  }, [startedAt, status, duration])

  const formatTime = (seconds) => {
    const mins = Math.floor(seconds / 60)
    const secs = seconds % 60

    return `${mins}:${secs
      .toString()
      .padStart(2, '0')}`
  }

  if (!joined) {
    return (
      <div style={styles.page}>
        <div style={styles.card}>
          <h1 style={styles.title}>
            ⚡ Math Battle
          </h1>

          <p style={styles.subtitle}>
            Create or join a multiplayer
            math challenge.
          </p>

          <input
            style={styles.input}
            placeholder="Enter your name"
            value={name}
            onChange={(e) =>
              setName(e.target.value)
            }
          />

          <button
            style={styles.primaryButton}
            onClick={createGame}
          >
            Create Game
          </button>

          <div style={styles.divider}>
            OR
          </div>

          <input
            style={styles.input}
            placeholder="Enter game code"
            value={gameCode}
            onChange={(e) =>
              setGameCode(
                e.target.value.toUpperCase()
              )
            }
          />

          <button
            style={styles.secondaryButton}
            onClick={joinGame}
          >
            Join Game
          </button>

          {error && (
            <div style={styles.error}>
              {error}
            </div>
          )}
        </div>
      </div>
    )
  }

  return (
    <div style={styles.page}>
      <div style={styles.gameContainer}>
        <div style={styles.header}>
          <div>
            <h1 style={styles.gameTitle}>
              🎮 Game: {gameCode}
            </h1>

            <div style={styles.status}>
              Status: {status.toUpperCase()}
            </div>
          </div>

          <div style={styles.timer}>
            ⏱ {formatTime(timeLeft)}
          </div>
        </div>

        {status === 'waiting' && (
          <button
            style={styles.primaryButton}
            onClick={startGame}
          >
            Start Game
          </button>
        )}

        <div style={styles.content}>
          <div style={styles.leaderboard}>
            <h2>🏆 Leaderboard</h2>

            {players.map((p, index) => (
              <div
                key={p.name}
                style={styles.playerRow}
              >
                <span>
                  #{index + 1} {p.name}
                </span>

                <span style={styles.score}>
                  {p.score}
                </span>
              </div>
            ))}
          </div>

          <div style={styles.questionBox}>
            {status === 'started' &&
              question && (
                <>
                  <h2 style={styles.question}>
                    {question.question}
                  </h2>

                  <input
                    style={styles.answerInput}
                    value={answer}
                    onChange={(e) =>
                      setAnswer(e.target.value)
                    }
                    placeholder="Your answer"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        submitAnswer()
                      }
                    }}
                  />

                  <button
                    style={styles.submitButton}
                    onClick={submitAnswer}
                  >
                    Submit Answer
                  </button>
                </>
              )}

            {status === 'waiting' && (
              <div style={styles.waiting}>
                Waiting for host to
                start the game...
              </div>
            )}

            {status === 'finished' &&
              winner && (
                <div style={styles.winnerBox}>
                  <h1>🏆 Winner</h1>

                  <h2>{winner.name}</h2>

                  <p>
                    Final Score:{' '}
                    {winner.score}
                  </p>
                </div>
              )}
          </div>
        </div>
      </div>
    </div>
  )
}

const styles = {
  page: {
    minHeight: '100vh',
    background: '#0f172a',
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
    fontFamily: 'Arial'
  },

  card: {
    background: '#1e293b',
    padding: 40,
    borderRadius: 20,
    width: 400,
    color: 'white',
    boxShadow:
      '0 10px 40px rgba(0,0,0,0.4)'
  },

  title: {
    marginBottom: 10,
    fontSize: 42
  },

  subtitle: {
    color: '#94a3b8',
    marginBottom: 30
  },

  input: {
    width: '100%',
    padding: 14,
    marginBottom: 16,
    borderRadius: 10,
    border: 'none',
    fontSize: 16,
    boxSizing: 'border-box'
  },

  primaryButton: {
    width: '100%',
    padding: 14,
    borderRadius: 10,
    border: 'none',
    background: '#2563eb',
    color: 'white',
    fontWeight: 'bold',
    cursor: 'pointer',
    marginBottom: 20,
    fontSize: 16
  },

  secondaryButton: {
    width: '100%',
    padding: 14,
    borderRadius: 10,
    border: 'none',
    background: '#16a34a',
    color: 'white',
    fontWeight: 'bold',
    cursor: 'pointer',
    fontSize: 16
  },

  divider: {
    textAlign: 'center',
    marginBottom: 20,
    color: '#94a3b8'
  },

  gameContainer: {
    width: '100%',
    maxWidth: 1100,
    background: '#1e293b',
    borderRadius: 20,
    padding: 30,
    color: 'white',
    boxShadow:
      '0 10px 40px rgba(0,0,0,0.4)'
  },

  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 30
  },

  gameTitle: {
    margin: 0
  },

  status: {
    marginTop: 10,
    color: '#94a3b8'
  },

  timer: {
    fontSize: 28,
    fontWeight: 'bold',
    background: '#0f172a',
    padding: '10px 20px',
    borderRadius: 12
  },

  content: {
    display: 'grid',
    gridTemplateColumns: '320px 1fr',
    gap: 30
  },

  leaderboard: {
    background: '#0f172a',
    borderRadius: 16,
    padding: 20
  },

  playerRow: {
    display: 'flex',
    justifyContent: 'space-between',
    marginBottom: 14,
    padding: 12,
    background: '#1e293b',
    borderRadius: 10
  },

  score: {
    fontWeight: 'bold',
    color: '#38bdf8'
  },

  questionBox: {
    background: '#0f172a',
    borderRadius: 16,
    padding: 40,
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'center',
    alignItems: 'center',
    minHeight: 400
  },

  question: {
    fontSize: 56,
    marginBottom: 30
  },

  answerInput: {
    width: 250,
    padding: 16,
    borderRadius: 10,
    border: 'none',
    fontSize: 24,
    textAlign: 'center',
    marginBottom: 20
  },

  submitButton: {
    padding: '14px 30px',
    borderRadius: 10,
    border: 'none',
    background: '#f59e0b',
    color: 'black',
    fontWeight: 'bold',
    fontSize: 18,
    cursor: 'pointer'
  },

  waiting: {
    fontSize: 24,
    color: '#94a3b8'
  },

  winnerBox: {
    textAlign: 'center'
  },

  error: {
    marginTop: 20,
    color: '#f87171'
  }
}

export default App