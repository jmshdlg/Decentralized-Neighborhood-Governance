import { describe, it, expect, beforeEach } from "vitest";
import { stringUtf8CV, uintCV, boolCV, principalCV } from "@stacks/transactions";

const ERR_NOT_AUTHORIZED = 100;
const ERR_INVALID_PROPOSAL_ID = 101;
const ERR_INVALID_VOTE_AMOUNT = 102;
const ERR_VOTING_CLOSED = 103;
const ERR_INSUFFICIENT_BALANCE = 104;
const ERR_PROPOSAL_NOT_FOUND = 105;
const ERR_QUORUM_NOT_MET = 106;
const ERR_ALREADY_VOTED = 107;
const ERR_INVALID_QUADRATIC_COST = 108;
const ERR_INVALID_START_TIME = 109;
const ERR_INVALID_DURATION = 110;
const ERR_INVALID_QUORUM = 111;
const ERR_INVALID_THRESHOLD = 112;
const ERR_PROPOSAL_ALREADY_EXECUTED = 113;
const ERR_INVALID_TOKEN_CONTRACT = 114;
const ERR_INVALID_TREASURY_CONTRACT = 115;
const ERR_TRANSFER_FAILED = 116;
const ERR_INVALID_MAX_VOTES = 117;
const ERR_INVALID_MIN_VOTES = 118;
const ERR_VOTE_NOT_ALLOWED = 119;
const ERR_INVALID_STATUS = 120;

interface Proposal {
  creator: string;
  description: string;
  startTime: number;
  endTime: number;
  yesVotes: number;
  noVotes: number;
  quorumRequired: number;
  threshold: number;
  executed: boolean;
  status: boolean;
  budgetRequested: number;
}

interface Vote {
  voteAmount: number;
  direction: boolean;
  timestamp: number;
}

interface Result<T> {
  ok: boolean;
  value: T;
}

class VotingEngineMock {
  state: {
    nextVoteId: number;
    quorumPercentage: number;
    votingDuration: number;
    tokenContract: string;
    treasuryContract: string;
    maxVotesPerUser: number;
    minVotesPerProposal: number;
    admin: string;
    proposals: Map<number, Proposal>;
    votes: Map<string, Vote>;
    userVoteCounts: Map<string, number>;
  } = {
    nextVoteId: 0,
    quorumPercentage: 50,
    votingDuration: 144,
    tokenContract: "SP000000000000000000002Q6VF78",
    treasuryContract: "SP000000000000000000002Q6VF78",
    maxVotesPerUser: 100,
    minVotesPerProposal: 1,
    admin: "ST1TEST",
    proposals: new Map(),
    votes: new Map(),
    userVoteCounts: new Map(),
  };
  blockHeight: number = 0;
  caller: string = "ST1TEST";
  transfers: Array<{ amount: number; from: string; to: string }> = [];
  releases: Array<{ amount: number; to: string }> = [];

  constructor() {
    this.reset();
  }

  reset() {
    this.state = {
      nextVoteId: 0,
      quorumPercentage: 50,
      votingDuration: 144,
      tokenContract: "SP000000000000000000002Q6VF78",
      treasuryContract: "SP000000000000000000002Q6VF78",
      maxVotesPerUser: 100,
      minVotesPerProposal: 1,
      admin: "ST1TEST",
      proposals: new Map(),
      votes: new Map(),
      userVoteCounts: new Map(),
    };
    this.blockHeight = 0;
    this.caller = "ST1TEST";
    this.transfers = [];
    this.releases = [];
  }

  isAdmin(caller: string): boolean {
    return caller === this.state.admin;
  }

  setQuorumPercentage(newQuorum: number): Result<boolean> {
    if (!this.isAdmin(this.caller)) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (newQuorum <= 0 || newQuorum > 100) return { ok: false, value: ERR_INVALID_QUORUM };
    this.state.quorumPercentage = newQuorum;
    return { ok: true, value: true };
  }

  setVotingDuration(newDuration: number): Result<boolean> {
    if (!this.isAdmin(this.caller)) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (newDuration <= 0) return { ok: false, value: ERR_INVALID_DURATION };
    this.state.votingDuration = newDuration;
    return { ok: true, value: true };
  }

  setTokenContract(newContract: string): Result<boolean> {
    if (!this.isAdmin(this.caller)) return { ok: false, value: ERR_NOT_AUTHORIZED };
    this.state.tokenContract = newContract;
    return { ok: true, value: true };
  }

  setTreasuryContract(newContract: string): Result<boolean> {
    if (!this.isAdmin(this.caller)) return { ok: false, value: ERR_NOT_AUTHORIZED };
    this.state.treasuryContract = newContract;
    return { ok: true, value: true };
  }

  createProposal(description: string, startTime: number, duration: number, quorum: number, threshold: number, budget: number): Result<number> {
    if (startTime < this.blockHeight) return { ok: false, value: ERR_INVALID_START_TIME };
    if (duration <= 0) return { ok: false, value: ERR_INVALID_DURATION };
    if (quorum <= 0 || quorum > 100) return { ok: false, value: ERR_INVALID_QUORUM };
    if (threshold <= 0) return { ok: false, value: ERR_INVALID_THRESHOLD };
    if (budget < 0) return { ok: false, value: ERR_INVALID_CONTRIB_AMOUNT };
    const id = this.state.nextVoteId;
    const proposal: Proposal = {
      creator: this.caller,
      description,
      startTime,
      endTime: startTime + duration,
      yesVotes: 0,
      noVotes: 0,
      quorumRequired: quorum,
      threshold,
      executed: false,
      status: true,
      budgetRequested: budget,
    };
    this.state.proposals.set(id, proposal);
    this.state.nextVoteId++;
    return { ok: true, value: id };
  }

  voteOnProposal(proposalId: number, voteAmount: number, direction: boolean): Result<boolean> {
    const proposal = this.state.proposals.get(proposalId);
    if (!proposal) return { ok: false, value: ERR_PROPOSAL_NOT_FOUND };
    if (proposalId <= 0) return { ok: false, value: ERR_INVALID_PROPOSAL_ID };
    if (voteAmount <= 0 || voteAmount > this.state.maxVotesPerUser) return { ok: false, value: ERR_INVALID_VOTE_AMOUNT };
    if (this.blockHeight < proposal.startTime || this.blockHeight > proposal.endTime) return { ok: false, value: ERR_VOTING_CLOSED };
    const voteKey = `${proposalId}-${this.caller}`;
    if (this.state.votes.has(voteKey)) return { ok: false, value: ERR_ALREADY_VOTED };
    const cost = voteAmount ** 2;
    this.transfers.push({ amount: cost, from: this.caller, to: this.state.tokenContract });
    if (direction) {
      proposal.yesVotes += voteAmount;
    } else {
      proposal.noVotes += voteAmount;
    }
    this.state.proposals.set(proposalId, proposal);
    this.state.votes.set(voteKey, { voteAmount, direction, timestamp: this.blockHeight });
    this.state.userVoteCounts.set(voteKey, voteAmount);
    return { ok: true, value: true };
  }

  executeProposal(proposalId: number): Result<boolean> {
    const proposal = this.state.proposals.get(proposalId);
    if (!proposal) return { ok: false, value: ERR_PROPOSAL_NOT_FOUND };
    if (this.blockHeight <= proposal.endTime) return { ok: false, value: ERR_VOTING_CLOSED };
    if (proposal.executed) return { ok: false, value: ERR_PROPOSAL_ALREADY_EXECUTED };
    const totalVotes = proposal.yesVotes + proposal.noVotes;
    const quorumRequired = (totalVotes * proposal.quorumRequired) / 100;
    if (totalVotes < quorumRequired) return { ok: false, value: ERR_QUORUM_NOT_MET };
    if (proposal.yesVotes < proposal.threshold) return { ok: false, value: ERR_INVALID_THRESHOLD };
    this.releases.push({ amount: proposal.budgetRequested, to: proposal.creator });
    proposal.executed = true;
    proposal.status = false;
    this.state.proposals.set(proposalId, proposal);
    return { ok: true, value: true };
  }

  getProposalCount(): Result<number> {
    return { ok: true, value: this.state.nextVoteId };
  }

  hasVoted(proposalId: number, voter: string): Result<boolean> {
    const voteKey = `${proposalId}-${voter}`;
    return { ok: true, value: this.state.votes.has(voteKey) };
  }
}

describe("VotingEngine", () => {
  let contract: VotingEngineMock;

  beforeEach(() => {
    contract = new VotingEngineMock();
    contract.reset();
  });

  it("creates a proposal successfully", () => {
    contract.blockHeight = 10;
    const result = contract.createProposal("Test Proposal", 10, 144, 50, 100, 500);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(0);
    const proposal = contract.state.proposals.get(0);
    expect(proposal?.description).toBe("Test Proposal");
    expect(proposal?.startTime).toBe(10);
    expect(proposal?.endTime).toBe(154);
    expect(proposal?.quorumRequired).toBe(50);
    expect(proposal?.threshold).toBe(100);
    expect(proposal?.budgetRequested).toBe(500);
  });

  it("rejects proposal with invalid start time", () => {
    contract.blockHeight = 20;
    const result = contract.createProposal("Invalid Start", 10, 144, 50, 100, 500);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_START_TIME);
  });

  it("rejects proposal with invalid duration", () => {
    const result = contract.createProposal("Invalid Duration", 0, 0, 50, 100, 500);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_DURATION);
  });

  it("rejects proposal with invalid quorum", () => {
    const result = contract.createProposal("Invalid Quorum", 0, 144, 101, 100, 500);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_QUORUM);
  });

  it("rejects vote on non-existent proposal", () => {
    const result = contract.voteOnProposal(99, 10, true);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_PROPOSAL_NOT_FOUND);
  });

  it("rejects execution before voting closed", () => {
    contract.createProposal("Early Execute", 0, 144, 50, 100, 500);
    const result = contract.executeProposal(0);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_VOTING_CLOSED);
  });

  it("rejects execution if threshold not met", () => {
    contract.createProposal("Threshold Fail", 0, 10, 50, 100, 500);
    contract.blockHeight = 5;
    contract.voteOnProposal(0, 50, true);
    contract.blockHeight = 15;
    const result = contract.executeProposal(0);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_THRESHOLD);
  });

  it("sets quorum percentage successfully", () => {
    const result = contract.setQuorumPercentage(60);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.quorumPercentage).toBe(60);
  });

  it("rejects quorum set by non-admin", () => {
    contract.caller = "ST2FAKE";
    const result = contract.setQuorumPercentage(60);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });

  it("sets voting duration successfully", () => {
    const result = contract.setVotingDuration(200);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.votingDuration).toBe(200);
  });

  it("returns correct proposal count", () => {
    contract.createProposal("Count1", 0, 144, 50, 100, 500);
    contract.createProposal("Count2", 0, 144, 50, 100, 500);
    const result = contract.getProposalCount();
    expect(result.ok).toBe(true);
    expect(result.value).toBe(2);
  });
});