import uuid

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from backend.board_models import BoardPlayer, BoardState
from backend.board_rules import choose_move, flips, legal, line_win, place
from backend.main import create_app


def state(game='gomoku', turn=1):
    size = 15 if game == 'gomoku' else 8
    board = [0] * (size * size)
    if game == 'reversi':
        board[27], board[28], board[35], board[36] = 2, 1, 1, 2
    return BoardState(id='test', game=game, mode='local', size=size, board=board, turn=turn,
                      players=[BoardPlayer(color=1, name='A', skin='tiger'),
                               BoardPlayer(color=2, name='B', skin='rabbit')], created_at=0, updated_at=0)


@pytest.mark.parametrize('dr,dc', [(0, 1), (1, 0), (1, 1), (1, -1)])
def test_gomoku_real_five_in_every_axis(dr, dc):
    game = state()
    cells = [(3+i*dr)*15 + 7+i*dc for i in range(5)]
    for cell in cells[:-1]:
        game.board[cell] = 1
    place(game, cells[-1], 1)
    assert game.status == 'finished' and game.winner == 1
    assert game.winning_cells == sorted(cells)


@pytest.mark.parametrize('neighbors', [[111, 113, 97, 127], [110, 111, 113, 82, 97, 127]])
def test_double_three_and_four_are_allowed_without_winning(neighbors):
    game = state()
    for cell in neighbors:
        game.board[cell] = 1
    place(game, 112, 1)
    assert game.board[112] == 1 and game.status == 'playing' and game.turn == 2


def test_overline_wins_but_row_wrap_and_gaps_do_not():
    game = state()
    for cell in [105, 106, 107, 109, 110]:
        game.board[cell] = 1
    place(game, 108, 1)
    assert len(game.winning_cells) == 6
    board = [0]*225
    for cell in [13, 14, 15, 16, 17]:
        board[cell] = 1
    assert not line_win(board, 15, 1)


def test_gomoku_draw_and_invalid_moves():
    game = state()
    for cell in (-1, 225):
        with pytest.raises(HTTPException):
            place(game, cell, 1)
    with pytest.raises(HTTPException):
        place(game, 112, 2)
    game.board = [1 if (r + 2*c) % 4 < 2 else 2 for r in range(15) for c in range(15)]
    assert not any(line_win(game.board, i, game.board[i]) for i in range(225))
    player = game.board[224]
    game.board[224] = 0; game.turn = player
    place(game, 224, player)
    assert game.winner == 0 and game.status == 'finished'
    with pytest.raises(HTTPException):
        place(game, 224, player)


def test_reversi_initial_moves_and_all_eight_flips():
    assert legal('reversi', state('reversi').board, 1) == [19, 26, 37, 44]
    board = [0]*64
    cell = 27
    captured = []
    for dr in (-1, 0, 1):
        for dc in (-1, 0, 1):
            if dr or dc:
                board[(3+dr)*8+3+dc] = 2
                board[(3+2*dr)*8+3+2*dc] = 1
                captured.append((3+dr)*8+3+dc)
    assert sorted(flips(board, cell, 1)) == sorted(captured)
    game = state('reversi'); game.board = board
    place(game, cell, 1)
    assert all(game.board[i] == 1 for i in captured)


def test_reversi_gap_edge_and_unbracketed_moves_rejected():
    game = state('reversi')
    with pytest.raises(HTTPException):
        place(game, 0, 1)
    board = [0]*64; board[7] = 2; board[8] = 1
    assert flips(board, 6, 1) == []  # no row wrapping
    board = [0]*64; board[1] = 2; board[3] = 1
    assert flips(board, 0, 1) == []  # a gap cannot bracket


def test_reversi_forced_pass_and_finish_with_empty_cells():
    game = state('reversi')
    game.board = [1]*64
    game.board[0], game.board[1], game.board[3], game.board[4] = 0, 2, 0, 2
    place(game, 0, 1)
    assert game.status == 'playing' and game.turn == 1
    assert game.history[-1].kind == 'pass' and game.history[-1].player == 2
    game.board[63] = 0
    place(game, 3, 1)
    assert game.status == 'finished' and game.winner == 1 and game.board[63] == 0


def test_reversi_final_move_can_end_in_a_draw():
    game = state('reversi')
    game.board = [2]*64
    for index in range(2, 32):
        game.board[index] = 1
    game.board[0] = 0
    place(game, 0, 1)
    assert game.board.count(1) == game.board.count(2) == 32
    assert game.status == 'finished' and game.winner == 0


def test_computer_uses_wins_blocks_and_a_legal_reversi_game_ends():
    for side in (1, 2):
        game = state()
        for cell in [109, 110, 111, 112]:
            game.board[cell] = side
        chosen = choose_move(game)
        assert chosen in (108, 113)
    game = state('reversi')
    for _ in range(60):
        if game.status != 'playing':
            break
        chosen = choose_move(game)
        assert chosen in legal(game.game, game.board, game.turn)
        place(game, chosen, game.turn)
    assert game.status == 'finished' and game.winner in (0, 1, 2)


@pytest.fixture
def client(tmp_path):
    with TestClient(create_app(tmp_path/'boards.sqlite3', 'http://testserver'),
                    headers={'origin': 'http://testserver'}) as client:
        client.post('/api/devices', json={}).raise_for_status()
        yield client


def create(client, game='gomoku', **kwargs):
    body = {'request_id': str(uuid.uuid4()), 'mode': 'local', **kwargs}
    response = client.post(f'/api/games/{game}/matches', json=body)
    assert response.status_code == 200, response.text
    return response.json(), body


def test_match_creation_move_replay_conflict_owner_and_restart(client):
    game, body = create(client)
    base = '/api/games/gomoku/matches'
    assert client.post(base, json=body).json()['id'] == game['id']
    assert client.post(base, json={**body, 'black_skin': 'dog'}).status_code == 409
    action = {'request_id': str(uuid.uuid4()), 'revision': 0, 'player': 1, 'cell': 112}
    path = f'{base}/{game["id"]}/actions'
    moved = client.post(path, json=action).json()
    assert moved['board'][112] == 1 and moved['revision'] == 1
    assert client.post(path, json=action).json() == moved
    assert client.post(path, json={**action, 'cell': 113}).status_code == 409
    assert client.post(path, json={**action, 'request_id': str(uuid.uuid4())}).status_code == 409
    with TestClient(client.app, headers={'origin': 'http://testserver'}) as other:
        other.post('/api/devices', json={})
        assert other.get(f'{base}/{game["id"]}').status_code == 404
    create(client)
    old = client.get(f'{base}/{game["id"]}').json()
    assert old['status'] == 'abandoned' and old['board'][112] == 1


def test_two_simultaneous_board_moves_commit_only_one(client):
    from concurrent.futures import ThreadPoolExecutor
    match, _ = create(client)
    path = f'/api/games/gomoku/matches/{match["id"]}/actions'
    def move(cell):
        return client.post(path, json={'request_id': str(uuid.uuid4()), 'revision': 0,
                                      'player': 1, 'cell': cell}).status_code
    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(move, [112, 113])) == [200, 409]
    saved = client.get(f'/api/games/gomoku/matches/{match["id"]}').json()
    assert saved['moves'] == 1 and saved['revision'] == 1


@pytest.mark.parametrize('game', ['gomoku', 'reversi'])
def test_ai_opening_human_action_and_resign_are_atomic(client, game):
    match, _ = create(client, game, mode='ai', human_color=2, black_skin='dragon', white_skin='rat')
    assert match['moves'] == 1 and match['turn'] == 2
    action = {'request_id': str(uuid.uuid4()), 'revision': 0, 'player': 2,
              'cell': match['legal_moves'][0]}
    path = f'/api/games/{game}/matches/{match["id"]}/actions'
    moved = client.post(path, json=action).json()
    assert moved['moves'] >= 3 and (moved['turn'] == 2 or moved['status'] == 'finished')
    assert moved['players'][0]['skin'] == 'dragon' and moved['players'][1]['skin'] == 'rat'
    resigned = client.post(path, json={'request_id': str(uuid.uuid4()), 'revision': moved['revision'],
                                     'player': 2, 'action': 'resign'}).json()
    assert resigned['winner'] == 1 and resigned['reason'] == 'resign'
    assert client.get('/api/me').json()['xp'] == 0


def test_local_match_custom_names_are_validated_and_snapshotted(client):
    base = '/api/games/gomoku/matches'
    nickname = client.get('/api/me').json()['nickname']
    plain, _ = create(client)
    assert [p['name'] for p in plain['players']] == [nickname, '친구']
    named, body = create(client, black_name=' 엄마 ', white_name='Dad2')
    assert [p['name'] for p in named['players']] == ['엄마', 'Dad2']
    assert client.post(base, json=body).json()['id'] == named['id']           # same request replays
    assert client.post(base, json={**body, 'white_name': '아빠'}).status_code == 409
    only_white, _ = create(client, white_name='동생', human_color=2)
    assert [p['name'] for p in only_white['players']] == ['친구', '동생']
    # NFD input is normalized to NFC like nicknames.
    import unicodedata
    nfd, _ = create(client, black_name=unicodedata.normalize('NFD', '할머니'))
    assert nfd['players'][0]['name'] == '할머니'
    for bad in ('a', '가'*13, '엄 마', 'admin1', '운영자님', 'hi!'):
        response = client.post(base, json={'request_id': str(uuid.uuid4()), 'mode': 'local', 'black_name': bad})
        assert response.status_code == 422, bad
    ai = client.post(base, json={'request_id': str(uuid.uuid4()), 'mode': 'ai', 'white_name': '알파'})
    assert ai.status_code == 422
    ai_default, _ = create(client, mode='ai')
    assert [p['name'] for p in ai_default['players']] == [nickname, '컴퓨터']
