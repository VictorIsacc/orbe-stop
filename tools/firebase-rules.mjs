import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const ns = "root.child('stopV1')";
const R = ns + ".child('rooms').child($room)";
const L = ns + ".child('leagues').child($league)";
const meta = R + ".child('meta')";
const round = R + ".child('rounds').child($round)";
const stopped = R + ".child('stops').child($round).exists()";
const earlyReview = R + ".child('reviewOpened').child($round)";
const duration = round + ".child('seconds')";
const attempt = R + ".child('attempts').child($round).child($uid)";
const elapsed = '(' + attempt + '.isNumber() && now >= ' + attempt + '.val() + ' + duration + '.val() * 1000)';
const authenticated = 'auth != null';
const member = authenticated + ' && ' + R + ".child('members').child(auth.uid).exists()";
const leagueMember = authenticated + ' && ' + L + ".child('members').child(auth.uid).exists()";
const roomHost = authenticated + ' && ' + meta + ".child('host').val() == auth.uid";
const leagueOwner = authenticated + ' && ' + L + ".child('meta/owner').val() == auth.uid";
const leagueArchived = L + ".child('meta/archivedAt').exists()";
const accessibleLeague = ns + ".child('leagues').child(" + meta + ".child('league').val()).child('members').child(auth.uid).exists()";
const readableScores = authenticated + ' && (' + member + ' || (' + meta + ".child('league').val() != '' && " + accessibleLeague + '))';
const open = round + ".exists() && now >= " + round + ".child('starts').val() && now < " + round + ".child('ends').val() && !" + stopped + ' && !' + earlyReview + '.exists()';
const closed = round + ".exists() && (now >= " + round + ".child('ends').val() || " + stopped + ')';
const id = key => key + '.matches(/^[a-f0-9]{32}$/)';
const roundId = '$round.matches(/^(0[1-9]|1[0-9]|2[0-8])$/)';
const required = fields => "newData.hasChildren(" + JSON.stringify(fields).replace(/"/g, "'") + ")";
const str = (max, min = 0) => 'newData.isString() && newData.val().length >= ' + min + ' && newData.val().length <= ' + max;
const integer = (low, high) => 'newData.isNumber() && newData.val() % 1 == 0 && newData.val() >= ' + low + ' && newData.val() <= ' + high;
const oneOf = (...values) => '(' + values.map(value => "newData.val() == '" + value + "'").join(' || ') + ')';
const validate = values => Object.fromEntries([...Object.entries(values).map(([key, condition]) => [key, { '.validate': condition }]), ['$other', { '.validate': false }]]);
const timestamp = 'newData.isNumber() && newData.val() == now';
const boundedIndex = '$index.matches(/^(0|[1-9]|1[0-9]|20)$/)';
const challengeResult = R + ".child('results').child($round)";
const challengeKey = ".child($requester).child($round).child($player).child($index)";
const challengeRoom = "newData.parent().parent().parent().parent().parent()";
const pendingPath = ".child('pendingRequests')" + challengeKey;
const revisedResult = challengeRoom + ".parent().child('results').child($round)";
const oldChallengeStatus = R + ".child('requests')" + challengeKey + ".child('status')";
const newChallengeStatus = challengeRoom + ".child('requests')" + challengeKey + ".child('status')";
const conditionalAnswers = Array.from({ length: 21 }, (_, index) => {
  const cat = meta + ".child('categories/" + index + "')";
  const field = "newData.parent().parent().child('inputs').child($round).child(auth.uid).child('values/" + index + "')";
  return "(!" + cat + ".exists() || (" + field + ".isString() && " + field + ".val().matches(/.*[^ \\t\\r\\n].*/)))";
});
const roomMembersAfter = "newData.parent().parent().child('meta')";
const leagueMembersAfter = "newData.parent().parent().child('meta')";
const liveLobby = "(" + meta + ".child('mode').val() == 'deferred' || !" + R + ".child('rounds/01').exists() || now < " + R + ".child('rounds/01/starts').val())";
const futureSubmission = "newData.parent().parent().child('inputs').child($round).child(auth.uid)";
const categories = { '.validate': "newData.hasChild('0')", '$index': { '.validate': boundedIndex + ' && ' + str(40, 1) } };
const scorePrefs = { unique: integer(0, 100), duplicate: integer(0, 100), invalid: integer(0, 100) };
const activeMember = member + ' && now < ' + meta + ".child('expiresAt').val()";
const waitingForRound = roundId + ' && !' + round + '.exists()';
const alertTime = timestamp + ' && (!data.exists() || now >= data.val() + 15000)';
const playerIsReady = "(($round == '01' && " + R + ".child('members').child($uid).child('ready').val() == true) || "
  + R + ".child('coordination/readiness').child($round).child($uid).val() == true)";

export const rules = { rules: { '.read': false, '.write': false, stopV1: {
  timedRounds: { '.read': authenticated },
  resultReview: { '.read': authenticated },
  roomManagement: { '.read': authenticated },
  roundChallenges: { '.read': authenticated },
  roundCoordination: { '.read': authenticated },
  rooms: { '$room': {
    '.write': roomHost + " && data.exists() && !newData.exists() && (" + meta + ".child('league').val() == '' || "
      + "!newData.parent().parent().child('leagues').child(" + meta + ".child('league').val()).child('matches').child($room).exists())",
    meta: {
      '.read': member,
      '.write': authenticated + ' && ' + id('$room') + " && !data.exists() && newData.child('host').val() == auth.uid",
      '.validate': required(['host','title','mode','createdAt','expiresAt','categories','league','early','correction','unique','duplicate','invalid']),
      ...validate({
        host: "newData.val() == auth.uid", title: str(40, 1), mode: oneOf('live','deferred'), createdAt: timestamp,
        expiresAt: 'newData.isNumber() && newData.val() > now && newData.val() <= now + 2678400000',
        league: "newData.isString() && (newData.val() == '' || (newData.val().matches(/^[a-f0-9]{32}$/) && " + ns
          + ".child('leagues').child(newData.val()).child('meta/owner').val() == auth.uid && !" + ns
          + ".child('leagues').child(newData.val()).child('meta/archivedAt').exists()))",
        early: "newData.isBoolean() && (newData.val() == false || newData.parent().child('mode').val() == 'live')",
        correction: oneOf('assisted','manual'), soleValidBonus: 'newData.isBoolean()',
        scoring: oneOf('classic','strategic'), stopPenalty: 'newData.isBoolean()', ...scorePrefs
      }), categories
    },
    members: {
      '.read': member,
      '$uid': {
        '.write': authenticated + ' && ' + id('$room') + " && $uid == auth.uid && newData.exists() && " + roomMembersAfter
          + ".exists() && now < " + roomMembersAfter + ".child('expiresAt').val() && " + liveLobby,
        '.validate': required(['name','joinedAt','ready']),
        ...validate({
          name: str(24, 1) + ' && (!data.exists() || newData.val() == data.val())',
          joinedAt: 'newData.isNumber() && ((!data.exists() && newData.val() == now) || (data.exists() && newData.val() == data.val()))',
          ready: 'newData.isBoolean()'
        })
      }
    },
    coordination: {
      '.read': member,
      reminder: {
        '.write': roomHost + ' && ' + activeMember + ' && newData.exists()',
        '.validate': alertTime
      },
      readiness: { '$round': { '$uid': {
        '.write': activeMember + ' && auth.uid == $uid && ' + waitingForRound + ' && newData.exists()',
        '.validate': 'newData.isBoolean()'
      } } },
      signals: { '$round': { '$uid': {
        '.write': activeMember + ' && auth.uid == $uid && !(' + roomHost + ') && ' + waitingForRound
          + ' && ' + playerIsReady + ' && newData.exists()',
        '.validate': alertTime
      } } }
    },
    rounds: {
      '.read': member,
      '$round': {
        '.write': roomHost + ' && ' + roundId + " && newData.exists() && now < " + meta + ".child('expiresAt').val() && "
          + "((!data.exists() && !" + R + ".child('pendingRequests').exists()) || (data.exists() && now < data.child('starts').val() && data.child('letter').isString() && newData.child('letter').isString() "
          + "&& newData.child('letter').val() != data.child('letter').val() && newData.child('starts').val() == data.child('starts').val() "
          + "&& newData.child('ends').val() == data.child('ends').val()))",
        '.validate': required(['starts','ends']) + " && (newData.hasChild('letter') != newData.hasChild('seconds'))",
        ...validate({
          letter: "newData.isString() && newData.val().matches(/^[A-ZÑ]$/)",
          seconds: integer(10, 300) + ' && ' + meta + ".child('mode').val() == 'deferred' && newData.parent().child('ends').val() >= newData.parent().child('starts').val() + newData.val() * 1000 && newData.parent().parent().parent().child('letters').child($round).exists()",
          starts: 'newData.isNumber() && newData.val() >= now - 10000 && newData.val() <= now + 2678400000',
          ends: "newData.isNumber() && newData.val() > now && newData.val() > newData.parent().child('starts').val() && newData.val() <= "
            + meta + ".child('expiresAt').val() && (" + meta + ".child('mode').val() == 'deferred' || newData.val() <= newData.parent().child('starts').val() + 300000)"
        })
      }
    },
    letters: { '$round': {
      '.read': member + ' && (' + R + ".child('attempts').child($round).child(auth.uid).exists() || ("
        + roomHost + ' && (' + closed + ' || ' + earlyReview + ".exists() || ("
        + duration + ".exists() && now < " + round + ".child('starts').val()))))",
      '.write': roomHost + ' && ' + roundId + " && newData.exists() && (!data.exists() || (" + duration
        + ".exists() && now < " + round + ".child('starts').val() && newData.val() != data.val()))",
      '.validate': "newData.isString() && newData.val().matches(/^[A-ZÑ]$/) && newData.parent().parent().child('rounds').child($round).child('seconds').exists()"
    } },
    attempts: { '$round': {
      '.read': roomHost,
      '$uid': {
        '.read': member + ' && $uid == auth.uid',
        '.write': member + ' && $uid == auth.uid && !data.exists() && newData.exists() && ' + open + ' && ' + duration + '.isNumber() && now + ' + duration + ".val() * 1000 <= " + round + ".child('ends').val()",
        '.validate': timestamp
      }
    } },
    deliveries: { '$round': {
      '.read': roomHost,
      '$uid': {
        '.write': member + ' && $uid == auth.uid && !data.exists() && newData.exists() && ' + open
          + " && newData.parent().parent().parent().child('inputs').child($round).child($uid).child('final').val() == true",
        '.validate': timestamp
      }
    } },
    reviewOpened: {
      '.read': member,
      '$round': {
        '.write': roomHost + ' && !data.exists() && newData.exists() && ' + open + ' && ' + duration + '.isNumber()',
        '.validate': timestamp
      }
    },
    inputs: { '$round': {
      '.read': roomHost + ' && ' + closed,
      '$uid': {
        '.read': '(' + member + ' && $uid == auth.uid) || (' + roomHost + ' && ' + earlyReview + ".exists() && (data.child('final').val() == true || " + elapsed + '))',
        '.write': member + ' && $uid == auth.uid && newData.exists() && ' + open + " && data.child('final').val() != true && (!"
          + duration + '.exists() || (' + attempt + '.isNumber() && !' + elapsed + '))',
        '.validate': required(['revision','final','values']),
        ...validate({
          revision: integer(1, 1000000) + ' && (!data.exists() || newData.val() > data.val())',
          final: 'newData.isBoolean()'
        }),
        values: { '.validate': "newData.hasChild('0')", '$index': {
          '.validate': boundedIndex + ' && ' + str(80) + ' && ' + meta + ".child('categories').child($index).exists()"
        } }
      }
    } },
    stops: {
      '.read': member,
      '$round': {
        '.write': member + ' && !data.exists() && ' + open + ' && ' + meta + ".child('early').val() == true && newData.val() == auth.uid && "
          + futureSubmission + ".child('final').val() == true && " + conditionalAnswers.join(' && ')
      }
    },
    requests: {
      '.read': roomHost,
      '$requester': {
        '.read': member + ' && auth.uid == $requester',
        '$round': { '$player': { '$index': {
          '.write': member + " && auth.uid == $requester && auth.uid != " + meta + ".child('host').val()"
            + ' && !data.exists() && newData.exists() && ' + roundId + ' && ' + challengeResult + '.exists()'
            + ' && ' + R + ".child('members').child($player).exists()"
            + ' && ' + boundedIndex + ' && ' + meta + ".child('categories').child($index).exists()"
            + ' && ' + challengeRoom + pendingPath + '.val() == true',
          '.validate': required(['status', 'reason', 'createdAt']),
          ...validate({ reason: str(240), createdAt: timestamp }),
          status: {
            '.write': roomHost + " && data.val() == 'pending' && newData.exists() && !"
              + challengeRoom + '.parent()' + pendingPath + '.exists()',
            '.validate': "(!data.exists() && newData.val() == 'pending') || (data.val() == 'pending' && (newData.val() == 'rejected' || "
              + "(newData.val() == 'accepted' && " + revisedResult + ".child('revision').isNumber() && "
              + revisedResult + ".child('revision').val() == (" + challengeResult + ".child('revision').exists() ? "
              + challengeResult + ".child('revision').val() + 1 : 1) && "
              + revisedResult + ".child('payload').val() != " + challengeResult + ".child('payload').val())))"
          }
        } } }
      }
    },
    pendingRequests: { '$requester': { '$round': { '$player': { '$index': {
      '.write': '(' + member + " && auth.uid == $requester && !data.exists() && newData.val() == true && !"
        + oldChallengeStatus + ".exists() && " + newChallengeStatus + ".val() == 'pending') || ("
        + roomHost + " && data.val() == true && !newData.exists() && " + oldChallengeStatus + ".val() == 'pending' && ("
        + newChallengeStatus + ".val() == 'accepted' || " + newChallengeStatus + ".val() == 'rejected'))"
    } } } } },
    results: {
      '.read': readableScores,
      '$round': {
        '.write': roomHost + ' && ' + roundId + ' && newData.exists() && ((!data.exists() && (' + closed + ' || ' + earlyReview
          + ".exists())) || (data.exists() && newData.child('revision').isNumber()))",
        '.validate': required(['payload','publishedAt']),
        ...validate({ payload: str(180000, 2),
          publishedAt: '((!data.exists() && ' + timestamp + ') || (data.exists() && newData.val() == data.val()))',
          revision: integer(0, 1000000) + " && ((!data.parent().exists() && newData.val() == 0) || "
            + "(data.parent().exists() && newData.val() == (!data.exists() ? 1 : data.val() + 1)))"
        })
      }
    }
  } },
  leagues: { '$league': {
    meta: {
      '.read': leagueMember,
      '.write': authenticated + ' && ' + id('$league') + " && !data.exists() && newData.child('owner').val() == auth.uid",
      '.validate': required(['owner','title','kind','createdAt']),
      ...validate({ owner: 'newData.val() == auth.uid', title: str(60, 1), kind: oneOf('league','championship'), createdAt: timestamp }),
      archivedAt: { '.write': leagueOwner + ' && !data.exists() && newData.exists()', '.validate': timestamp }
    },
    members: {
      '.read': leagueMember,
      '$uid': {
        '.write': authenticated + ' && ' + id('$league') + ' && $uid == auth.uid && !data.exists() && newData.exists() && !'
          + leagueArchived + ' && ' + leagueMembersAfter + '.exists()',
        '.validate': required(['name','joinedAt']),
        ...validate({ name: str(24, 1), joinedAt: timestamp })
      }
    },
    matches: {
      '.read': leagueMember,
      '$room': { '.write': leagueOwner + " && data.exists() && !newData.exists() && "
        + roomHost + " && " + meta + ".child('league').val() == $league && !newData.parent().parent().parent().parent().child('rooms').child($room).exists()", '$round': {
        '.write': leagueOwner + " && !" + leagueArchived + " && !data.exists() && newData.val() == true && " + meta + ".child('league').val() == $league && "
          + R + ".child('results').child($round).exists()"
      } }
    }
  } }
} } };

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await writeFile(new URL('../database.rules.json', import.meta.url), JSON.stringify(rules, null, 2) + '\n');
}
